export interface ExtractedChapter {
  url: string;
  title: string;
  bookTitle?: string;
  bookId?: string;
  paragraphs: string[];
  nextChapterUrl: string | null;
  siteKey: string;
  extractedAt: number;
}

export interface SentenceItem {
  id: number;
  original: string;
  translated: string;
}

export interface TranslatedChapter {
  url: string;
  title: string;
  sentences: SentenceItem[];
  nextChapterUrl: string | null;
  translatedAt: number;
  lastReadAt?: number;
  updatedAt?: number;
}

export interface SavedBook {
  bookKey: string;
  title: string;
  bookTitle?: string;
  bookId?: string;
  titleEdited?: boolean;
  lastChapterTitle: string;
  lastChapterUrl: string;
  lastSentenceIndex: number;
  isSaved: boolean;
  updatedAt: number;
}

export interface GlossaryEntry {
  id?: number;
  bookId: string | 'GLOBAL';
  source: string;
  target: string;
  caseSensitive?: boolean;
  novelKey?: string;
  sourceTerm?: string;
  targetTerm?: string;
}

export const CURRENT_SETTINGS_VERSION = 2;

export type TtsVoiceId = 'vi-VN-Piper-NgocHuyen';

export interface AppSettings {
  settingsVersion?: number;
  hoaiMyNoticeDismissed?: boolean;
  provider: 'gemini' | 'openai' | 'ollama';
  apiKey: string;
  baseUrl?: string;
  ttsBaseUrl?: string;
  ttsVoice?: TtsVoiceId;
  model: string;
  targetLang: string;
  speechRate: number;
  voiceId?: string;
}

export interface TTSOptions {
  rate: number;
  voiceId?: string;
  lang?: string;
  onError?: (error: Error) => void;
}

export interface TTSProvider {
  speak(
    text: string,
    options: TTSOptions,
    onProgress?: (currentTime: number, duration: number) => void,
  ): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  getVoices(): Promise<{ id: string; name: string; lang: string }[]>;
}

export type ExtensionMessage =
  | { type: 'EXTRACT_CHAPTER'; tabId: number; url?: string; options?: { skipAuthorNote?: boolean } }
  | { type: 'EXTRACT_CHAPTER_RESULT'; chapter: ExtractedChapter }
  | { type: 'EXTRACT_CHAPTER_ERROR'; error: string };

export interface PrefetchedChapter {
  url: string;
  title: string;
  sentences: string[];
  translatedSentences: string[];
  nextUrl?: string;
  fetchedAt: number;
}

export interface NovelVoiceBackupV1 {
  version: 1;
  exportedAt: string;
  books: unknown[];
  progress: unknown[];
  settings?: unknown;
  glossary?: GlossaryEntry[];
}
