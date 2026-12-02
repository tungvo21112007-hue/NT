import Dexie, { type Table } from 'dexie';
import { CURRENT_SETTINGS_VERSION, type AppSettings, type GlossaryEntry, type SavedBook, type TranslatedChapter } from './types';
const SETTINGS_KEY = 'appSettings';
const DEFAULT_VOICE = 'vi-VN-Piper-NgocHuyen' as const;
export const DEFAULT_SETTINGS: AppSettings = {
  settingsVersion: CURRENT_SETTINGS_VERSION, hoaiMyNoticeDismissed: true,
  provider: 'ollama', apiKey: '', model: '', targetLang: 'vi', speechRate: 1, ttsBaseUrl: '', ttsVoice: DEFAULT_VOICE,
};
const optStr = (v: unknown) => v === undefined || typeof v === 'string';
function isAppSettings(value: unknown): value is AppSettings {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<AppSettings>;
  return ['gemini', 'openai', 'ollama'].includes(s.provider ?? '') &&
    typeof s.apiKey === 'string' && typeof s.model === 'string' && typeof s.targetLang === 'string' && typeof s.speechRate === 'number' &&
    optStr(s.baseUrl) && optStr(s.ttsBaseUrl) && optStr(s.voiceId);
}
class NovelVoiceDatabase extends Dexie {
  chapters!: Table<TranslatedChapter, string>;
  glossary!: Table<GlossaryEntry, number>;
  books!: Table<SavedBook, string>;
  constructor() {
    super('NovelVoice');
    this.version(1).stores({ chapters: '&url', glossary: '++id, novelKey, [novelKey+sourceTerm]' });
    this.version(2).stores({ chapters: '&url', glossary: '++id, novelKey, [novelKey+sourceTerm]', books: '&bookKey, isSaved, updatedAt' });
    this.version(3).stores({ chapters: '&url', glossary: '++id, bookId, novelKey, [bookId+source]', books: '&bookKey, isSaved, updatedAt' });
  }
}
export const db = new NovelVoiceDatabase();
export async function pruneChapterCache(maxChapters = 80, protectedUrl?: string): Promise<number> {
  try {
    const totalCount = await db.chapters.count();
    if (totalCount <= maxChapters) return 0;
    const ts = (c: TranslatedChapter) => c.lastReadAt ?? c.updatedAt ?? c.translatedAt ?? 0;
    const toDelete = (await db.chapters.toArray()).filter((c) => !protectedUrl || c.url !== protectedUrl).sort((a, b) => ts(a) - ts(b)).slice(0, totalCount - maxChapters).map((c) => c.url);
    if (toDelete.length) await db.chapters.bulkDelete(toDelete);
    return toDelete.length;
  } catch (error) { console.warn('[NovelVoice Storage] pruneChapterCache error:', error); return 0; }
}
export const chapterStorage = {
  get: (url: string) => db.chapters.get(url),
  put: (chapter: TranslatedChapter) => { const p = db.chapters.put(chapter); void Promise.resolve(p).then(() => pruneChapterCache(80, chapter.url)).catch(() => {}); return p; },
  delete: (url: string) => db.chapters.delete(url),
};
export const saveChapter = chapterStorage.put;
export const glossaryStorage = {
  async getForBook(bookId?: string): Promise<GlossaryEntry[]> {
    const target = bookId?.trim();
    return (await db.glossary.toArray()).filter((e) => { const bId = e.bookId ?? e.novelKey ?? 'GLOBAL'; return bId === 'GLOBAL' || (target && bId === target); });
  },
  list: (novelKey: string) => db.glossary.where('novelKey').equals(novelKey).toArray(),
  get: (id: number) => db.glossary.get(id),
  put: (entry: GlossaryEntry) => db.glossary.put(entry),
  delete: (id: number) => db.glossary.delete(id),
  clear: () => db.glossary.clear(),
  all: () => db.glossary.toArray(),
};
const bySavedThenTime = (a: SavedBook, b: SavedBook) => Number(b.isSaved) - Number(a.isSaved) || b.updatedAt - a.updatedAt;
function normalizeChapterUrl(value: string): string {
  try { const u = new URL(value); u.search = ''; u.hash = ''; u.pathname = u.pathname.replace(/\/+$/u, ''); return u.href; } catch { return value; }
}
export async function upsertBookProgress(book: SavedBook): Promise<void> {
  await db.transaction('rw', db.books, async () => {
    const existing = await db.books.get(book.bookKey), normUrl = normalizeChapterUrl(book.lastChapterUrl);
    const duplicates = (await db.books.toArray()).filter((c) => c.bookKey !== book.bookKey && (normalizeChapterUrl(c.lastChapterUrl) === normUrl || Boolean(book.bookId && c.bookId === book.bookId)));
    const prev = duplicates.sort(bySavedThenTime)[0], edited = existing?.titleEdited ? existing : prev?.titleEdited ? prev : undefined;
    await db.books.put({
      ...prev, ...existing, ...book,
      title: edited?.title ?? book.bookTitle ?? existing?.bookTitle ?? prev?.bookTitle ?? existing?.title ?? prev?.title ?? book.title,
      bookTitle: book.bookTitle ?? existing?.bookTitle ?? prev?.bookTitle, bookId: book.bookId ?? existing?.bookId ?? prev?.bookId,
      titleEdited: existing?.titleEdited ?? prev?.titleEdited, isSaved: Boolean(existing?.isSaved || prev?.isSaved || book.isSaved),
    });
    await db.books.bulkDelete(duplicates.map(({ bookKey }) => bookKey));
  });
}
export async function toggleSaveBook(book: SavedBook, isSaved = !book.isSaved): Promise<void> {
  await db.transaction('rw', db.books, async () => { await db.books.put({ ...((await db.books.get(book.bookKey)) ?? book), isSaved, updatedAt: Date.now() }); });
}
export const renameSavedBook = (bookKey: string, title: string): Promise<number> => db.books.update(bookKey, { title, titleEdited: true, updatedAt: Date.now() });
export const getSavedBooks = async (): Promise<SavedBook[]> => (await db.books.toArray()).sort(bySavedThenTime);
export const getBook = (bookKey: string): Promise<SavedBook | undefined> => db.books.get(bookKey);
export const deleteBook = (bookKey: string): Promise<void> => db.books.delete(bookKey);
export async function cleanDuplicateBooks(): Promise<number> {
  return db.transaction('rw', db.books, async () => {
    const allBooks = await db.books.toArray(), malformed = allBooks.filter((b) => typeof b.isSaved !== 'boolean');
    await db.books.bulkDelete(malformed.map(({ bookKey }) => bookKey));
    let removed = malformed.length;
    const groups = new Map<string, SavedBook[]>();
    for (const b of allBooks) {
      if (typeof b.isSaved !== 'boolean') continue;
      const key = b.bookId ? `id:${b.bookId}` : `url:${normalizeChapterUrl(b.lastChapterUrl)}`;
      groups.set(key, [...(groups.get(key) ?? []), b]);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const latest = [...group].sort((a, b) => b.updatedAt - a.updatedAt)[0];
      const canonical = group.find((b) => b.bookKey.startsWith('qidian:') && !b.bookKey.startsWith('qidian:title:')) ?? latest;
      const titleSource = group.find((b) => b.titleEdited) ?? group.find((b) => b.bookTitle) ?? latest;
      await db.books.put({
        ...latest, bookKey: canonical.bookKey, title: titleSource.title,
        bookTitle: titleSource.bookTitle ?? canonical.bookTitle, bookId: group.find((b) => b.bookId)?.bookId,
        titleEdited: titleSource.titleEdited, isSaved: group.some((b) => b.isSaved),
      });
      const obsolete = group.filter((b) => b.bookKey !== canonical.bookKey).map(({ bookKey }) => bookKey);
      await db.books.bulkDelete(obsolete);
      removed += obsolete.length;
    }
    return removed;
  });
}
export const settingsStorage = {
  async get(): Promise<AppSettings> {
    const raw: unknown = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
    if (!isAppSettings(raw)) return DEFAULT_SETTINGS;
    const current = { ...raw };
    if ((current.settingsVersion ?? 1) < CURRENT_SETTINGS_VERSION || current.ttsVoice !== DEFAULT_VOICE) {
      current.settingsVersion = CURRENT_SETTINGS_VERSION;
      current.ttsVoice = DEFAULT_VOICE;
      current.hoaiMyNoticeDismissed = true;
      await chrome.storage.local.set({ [SETTINGS_KEY]: current });
    }
    return current;
  },
  async set(settings: AppSettings): Promise<void> { await chrome.storage.local.set({ [SETTINGS_KEY]: settings }); },
};
