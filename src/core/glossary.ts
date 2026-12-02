import type { GlossaryEntry } from './types';
import { db, glossaryStorage } from './storage';
export { type GlossaryEntry };
export const escapeRegExp = (string: string): string => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function applyGlossary(text: string, entries: GlossaryEntry[]): string {
  if (!text || !entries?.length) return text;
  const valid = entries
    .map((e) => ({ source: (e.source ?? e.sourceTerm ?? '').trim(), target: e.target ?? e.targetTerm ?? '', caseSensitive: Boolean(e.caseSensitive) }))
    .filter((e) => e.source.length > 0)
    .sort((a, b) => b.source.length - a.source.length);
  if (!valid.length) return text;
  const sensitive = new Map<string, string>(), insensitive = new Map<string, string>();
  for (const { source, target, caseSensitive } of valid) {
    const map = caseSensitive ? sensitive : insensitive;
    const key = caseSensitive ? source : source.toLowerCase();
    if (!map.has(key)) map.set(key, target);
  }
  const regex = new RegExp(valid.map((e) => escapeRegExp(e.source)).join('|'), 'giu');
  return text.replace(regex, (match) => sensitive.get(match) ?? insensitive.get(match.toLowerCase()) ?? match);
}
export const getGlossaryEntries = async (bookId?: string): Promise<GlossaryEntry[]> => glossaryStorage.getForBook(bookId);
export const deleteGlossaryEntry = async (id: number): Promise<void> => glossaryStorage.delete(id);
export async function saveGlossaryEntry(entry: GlossaryEntry): Promise<number> {
  return db.glossary.put({
    ...entry,
    bookId: entry.bookId || 'GLOBAL',
    source: (entry.source || entry.sourceTerm || '').trim(),
    target: entry.target ?? entry.targetTerm ?? '',
    caseSensitive: Boolean(entry.caseSensitive),
  });
}
export function parseGlossaryRules(rawText: string, defaultBookId = 'GLOBAL'): Omit<GlossaryEntry, 'id'>[] {
  const results: Omit<GlossaryEntry, 'id'>[] = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const match = line.match(/\s*(?:=|->|→|:)\s*/);
    if (!match || match.index === undefined) continue;
    const source = line.slice(0, match.index).trim();
    if (source) results.push({ bookId: defaultBookId, source, target: line.slice(match.index + match[0].length).trim(), caseSensitive: false });
  }
  return results;
}
