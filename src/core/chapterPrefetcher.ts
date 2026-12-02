import type { AppSettings, PrefetchedChapter } from './types';
import { extractChapter } from '../content/extractor';
import { splitIntoSentences, translateParagraphs } from './translator';
import { settingsStorage } from './storage';
export { type PrefetchedChapter };
export interface PrefetchConfig { apiKey?: string; baseUrl?: string; model?: string; provider?: 'gemini' | 'openai' | 'ollama'; chapterBaseUrl?: string; }
const prefetchCache = new Map<string, PrefetchedChapter>();
const normalizeKey = (url: string) => url.replace(/\/+$/, '').split('#')[0];
export function resolveAbsoluteUrl(targetUrl: string, baseUrl?: string): string {
  try { return new URL(targetUrl, baseUrl || (typeof window !== 'undefined' ? window.location?.href : undefined)).href; }
  catch { return targetUrl; }
}
function storeInCache(key: string, chapter: PrefetchedChapter): void {
  prefetchCache.delete(key);
  prefetchCache.set(key, chapter);
  while (prefetchCache.size > 2) {
    const oldest = prefetchCache.keys().next().value;
    if (oldest !== undefined) prefetchCache.delete(oldest);
  }
}
export function getPrefetchedChapter(url: string): PrefetchedChapter | null {
  if (prefetchCache.has(url)) return prefetchCache.get(url)!;
  const trimmed = normalizeKey(url);
  for (const [key, val] of prefetchCache) if (normalizeKey(key) === trimmed) return val;
  return null;
}
export const clearPrefetchCache = (): void => prefetchCache.clear();
export async function prefetchNextChapter(nextUrl: string, config: PrefetchConfig = {}, chapterBaseUrl?: string): Promise<PrefetchedChapter | null> {
  if (!nextUrl || !nextUrl.trim()) return null;
  const rawUrl = nextUrl.trim();
  let url: string;
  try { url = new URL(rawUrl, chapterBaseUrl || config.chapterBaseUrl).href; }
  catch { console.warn(`[NovelVoice Prefetcher] Cannot resolve URL (invalid or missing base): ${rawUrl}`); return null; }
  if (!/^https?:\/\//.test(url)) { console.warn(`[NovelVoice Prefetcher] Non-HTTP URL rejected: ${url}`); return null; }
  const cached = getPrefetchedChapter(url);
  if (cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000) return cached;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3_500);
    let html: string;
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) { console.warn(`[NovelVoice Prefetcher] Failed to fetch next chapter (${response.status}): ${url}`); return null; }
      html = await response.text();
    } finally { clearTimeout(timeout); }
    if (!html || !html.trim()) return null;
    if (typeof DOMParser === 'undefined') { console.warn('[NovelVoice Prefetcher] DOMParser is not available.'); return null; }
    let skipAuthorNote = true;
    try { if (typeof localStorage !== 'undefined') skipAuthorNote = localStorage.getItem('novelvoice-skip-author-note') !== 'false'; } catch { /* ignore */ }
    const extracted = extractChapter(new DOMParser().parseFromString(html, 'text/html'), url, undefined, { skipAuthorNote });
    if (!extracted || !extracted.paragraphs.length) { console.warn(`[NovelVoice Prefetcher] No chapter content found in ${url}`); return null; }
    const sentences = splitIntoSentences(extracted.paragraphs);
    if (!sentences.length) return null;
    let translatedSentences: string[] = [];
    try {
      const stored = await settingsStorage.get().catch(() => null);
      const provider = config.provider ?? stored?.provider ?? 'ollama';
      const apiKey = config.apiKey ?? stored?.apiKey ?? '';
      const model = config.model ?? stored?.model ?? '';
      if ((provider === 'ollama' && model) || (apiKey && model)) {
        const settings: Partial<AppSettings> = { provider, apiKey, model, baseUrl: config.baseUrl ?? stored?.baseUrl };
        translatedSentences = await translateParagraphs(sentences.slice(0, 2), settings);
      }
    } catch (err) { console.warn('[NovelVoice Prefetcher] First-batch pre-translation skipped:', err); }
    const nextUrlResolved = extracted.nextChapterUrl ? resolveAbsoluteUrl(extracted.nextChapterUrl, url) : undefined;
    const prefetched: PrefetchedChapter = { url, title: extracted.title, sentences, translatedSentences, nextUrl: nextUrlResolved, fetchedAt: Date.now() };
    console.info(`[Prefetcher] Prefetched chapter: "${extracted.title}", nextUrl: ${nextUrlResolved || 'NONE'}`);
    storeInCache(url, prefetched);
    return prefetched;
  } catch (err) {
    console.warn(`[NovelVoice Prefetcher] Safe prefetch aborted for ${url}:`, err);
    return null;
  }
}
