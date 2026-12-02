import { db, settingsStorage } from './storage';
import type { AppSettings, GlossaryEntry, NovelVoiceBackupV1, SavedBook } from './types';
export { type NovelVoiceBackupV1 };
export async function exportLibraryBackup(): Promise<NovelVoiceBackupV1> {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    books: await db.books.toArray(),
    progress: [],
    settings: await settingsStorage.get().catch(() => undefined),
    glossary: await db.glossary.toArray().catch(() => []),
  };
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
export async function importLibraryBackup(data: unknown): Promise<{ booksRestored: number }> {
  if (typeof data !== 'object' || data === null) throw new Error('Dữ liệu sao lưu không hợp lệ: Định dạng tập tin phải là đối tượng JSON.');
  const payload = data as Partial<NovelVoiceBackupV1>;
  if (payload.version !== 1) throw new Error(`Phiên bản sao lưu không được hỗ trợ (version: ${String(payload.version)}). Chỉ hỗ trợ phiên bản 1.`);
  if (!Array.isArray(payload.books)) throw new Error('Dữ liệu sao lưu không hợp lệ: Danh sách truyện (books) phải là một mảng.');
  const validBooks = payload.books.map((raw, i): SavedBook => {
    if (typeof raw !== 'object' || raw === null) throw new Error(`Dữ liệu truyện tại vị trí #${i} không đúng cấu trúc.`);
    const b = raw as Record<string, unknown>;
    const bookKey = str(b.bookKey);
    if (typeof b.bookKey !== 'string' || !bookKey) throw new Error(`Truyện tại vị trí #${i} thiếu trường bookKey hợp lệ.`);
    const title = str(b.title) ?? str(b.bookTitle) ?? '';
    if (!title) throw new Error(`Truyện "${b.bookKey}" thiếu tiêu đề hợp lệ.`);
    return {
      bookKey, title, bookTitle: str(b.bookTitle), bookId: str(b.bookId),
      titleEdited: typeof b.titleEdited === 'boolean' ? b.titleEdited : false,
      lastChapterTitle: typeof b.lastChapterTitle === 'string' ? b.lastChapterTitle : '',
      lastChapterUrl: typeof b.lastChapterUrl === 'string' ? b.lastChapterUrl : '',
      lastSentenceIndex: num(b.lastSentenceIndex) ?? 0,
      isSaved: typeof b.isSaved === 'boolean' ? b.isSaved : true,
      updatedAt: num(b.updatedAt) ?? Date.now(),
    };
  });
  await db.transaction('rw', db.books, async () => { for (const book of validBooks) await db.books.put(book); });
  if (typeof payload.settings === 'object' && payload.settings !== null) {
    try {
      const incoming = payload.settings as Partial<AppSettings>;
      const current = await settingsStorage.get();
      const apiKey = typeof incoming.apiKey === 'string' && incoming.apiKey.trim() ? incoming.apiKey.trim() : current.apiKey;
      await settingsStorage.set({ ...current, ...incoming, apiKey });
    } catch (err) { console.warn('[NovelVoice Backup] Could not restore settings:', err); }
  }
  if (Array.isArray(payload.glossary)) {
    try {
      await db.transaction('rw', db.glossary, async () => {
        for (const item of payload.glossary!) {
          if (typeof item !== 'object' || item === null) continue;
          const g = item as Partial<GlossaryEntry>;
          const source = (g.source ?? g.sourceTerm ?? '').trim();
          if (source) await db.glossary.put({ bookId: g.bookId ?? g.novelKey ?? 'GLOBAL', source, target: g.target ?? g.targetTerm ?? '', caseSensitive: Boolean(g.caseSensitive) });
        }
      });
    } catch (err) { console.warn('[NovelVoice Backup] Could not restore glossary:', err); }
  }
  return { booksRestored: validBooks.length };
}
