import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS, cleanDuplicateBooks, deleteBook, getSavedBooks, glossaryStorage,
  renameSavedBook, settingsStorage, toggleSaveBook,
} from '../core/storage';
import { createBookKey } from '../core/bookKey';
import { deleteGlossaryEntry, parseGlossaryRules, saveGlossaryEntry } from '../core/glossary';
import { NEURAL_VOICE_ID } from '../core/tts/neuralTts';
import { localNovelVoiceServerOrigin, normalizeLanServerOrigin } from '../core/localServer';
import type { AppSettings, SavedBook } from '../core/types';
import { useAudioQueue } from './hooks/useAudioQueue';
import { useMediaSession } from './hooks/useMediaSession';
import { useReaderSettings } from './hooks/useReaderSettings';
import { useSleepTimer } from './hooks/useSleepTimer';
import { useTheme } from './hooks/useTheme';
import { getReaderTab } from '../platform/readerTab';
import { Header } from './components/Header';
import { ReadingView } from './components/ReadingView';
import { PlayerControls } from './components/PlayerControls';
import { ChapterQueueDrawer } from './components/ChapterQueueDrawer';
import { BookshelfDrawer } from './components/BookshelfDrawer';
import { GlossaryModal, type GlossaryEntry } from './components/GlossaryModal';
import { SettingsModal, type ApiPreset } from './components/SettingsModal';

const AUTO_NEXT_KEY = 'autoNextChapter';
const SKIP_AUTHOR_NOTE_KEY = 'novelvoice-skip-author-note';
const API_KEYS_KEY = 'apiKeysByPreset';
const ACTIVE_PRESET_KEY = 'activeApiPreset';

const API_PRESETS: ApiPreset[] = [
  { id: 'gemini', name: 'Gemini Flash', provider: 'gemini', baseUrl: '', model: 'gemini-3.8-flash' },
  { id: 'deepseek', name: 'DeepSeek-V3', provider: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'groq', name: 'Groq (Free)', provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { id: 'openrouter', name: 'OpenRouter', provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-chat' },
  { id: 'local-qt', name: 'Local QT (0đ)', provider: 'openai', baseUrl: 'http://127.0.0.1:8787/v1', model: 'ngocdang83/HachimiMT-60-QT' },
];

type ActivePanel = 'books' | 'queue' | 'glossary' | 'settings' | null;

function parseApiKeysByPreset(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) if (typeof v === 'string') result[k] = v;
  }
  return result;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [apiKeysByPreset, setApiKeysByPreset] = useState<Record<string, string>>({});
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [autoNext, setAutoNext] = useState(false);
  const [skipAuthorNote, setSkipAuthorNote] = useState<boolean>(() => {
    try { return localStorage.getItem(SKIP_AUTHOR_NOTE_KEY) !== 'false'; } catch { return true; }
  });
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [glossaryEntries, setGlossaryEntries] = useState<GlossaryEntry[]>([]);
  const [books, setBooks] = useState<SavedBook[]>([]);
  const [settingsReady, setSettingsReady] = useState(false);
  const [localServerOnline, setLocalServerOnline] = useState<boolean | null>(null);
  const [serverLatency, setServerLatency] = useState<number | null>(null);
  const [serverError, setServerError] = useState('');
  const [bookNavigationError, setBookNavigationError] = useState('');

  const navigationCancel = useRef<(() => void) | null>(null);
  const healthController = useRef<AbortController | null>(null);
  const sleepTimerRef = useRef<{ checkSentenceBoundary: () => boolean; checkChapterBoundary: () => boolean }>({ checkSentenceBoundary: () => false, checkChapterBoundary: () => false });

  const player = useAudioQueue(settings, autoNext, sleepTimerRef, skipAuthorNote);
  const sleepTimer = useSleepTimer({ isPlaying: player.status === 'playing', onTriggerPause: player.pause });
  sleepTimerRef.current = sleepTimer;

  useMediaSession({
    title: books.find((b) => b.bookKey === player.bookKey)?.title || 'NovelVoice',
    chapterTitle: player.chapter?.title,
    isPlaying: player.status === 'playing',
    onPlay: () => void player.play(),
    onPause: player.pause,
    onPrevious: () => { if (player.chapter && player.currentIndex > 0) player.seekTo(player.currentIndex - 1); },
    onNext: () => { if (player.chapter && player.currentIndex < player.chapter.sentences.length - 1) player.seekTo(player.currentIndex + 1); },
  });

  const readerSettings = useReaderSettings();
  const { isDark, toggleTheme } = useTheme();
  const serverOrigin = localNovelVoiceServerOrigin(settings.ttsBaseUrl || settings.baseUrl);

  const toggleSkipAuthorNote = (value: boolean) => {
    setSkipAuthorNote(value);
    try { localStorage.setItem(SKIP_AUTHOR_NOTE_KEY, String(value)); } catch { /* ignore */ }
  };

  const refreshGlossary = useCallback(async () => {
    try { setGlossaryEntries(await glossaryStorage.all()); } catch { /* no-op */ }
  }, []);

  const refreshBooks = useCallback(async () => { setBooks(await getSavedBooks()); }, []);

  const syncGlossary = async (fn: () => Promise<unknown>) => {
    await fn();
    await refreshGlossary();
    await player.reloadGlossary();
  };

  const checkLocalServer = useCallback(async () => {
    healthController.current?.abort();
    const controller = new AbortController();
    healthController.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 2000);
    const start = performance.now();
    try {
      const res = await fetch(`${serverOrigin}/health`, { signal: controller.signal });
      const latency = Math.round(performance.now() - start);
      if (healthController.current === controller) {
        setLocalServerOnline(res.ok);
        setServerLatency(res.ok ? latency : null);
        setServerError(res.ok ? '' : `HTTP ${res.status} từ ${serverOrigin}`);
      }
    } catch (err) {
      if (healthController.current === controller) {
        setLocalServerOnline(false);
        setServerLatency(null);
        setServerError(
          err instanceof DOMException && err.name === 'AbortError'
            ? `Hết thời gian chờ (2s) tới ${serverOrigin} — kiểm tra IP Mac, Wi-Fi hoặc quyền Local Network.`
            : `Không kết nối được ${serverOrigin} — kiểm tra server Mac hoặc quyền Local Network.`,
        );
      }
    } finally {
      window.clearTimeout(timeout);
    }
  }, [serverOrigin]);

  useEffect(() => {
    void Promise.all([
      settingsStorage.get(),
      chrome.storage.local.get([AUTO_NEXT_KEY, API_KEYS_KEY, ACTIVE_PRESET_KEY]),
    ]).then(([saved, local]) => {
      const keys = parseApiKeysByPreset(local[API_KEYS_KEY]);
      const matched = API_PRESETS.find((p) => p.id === local[ACTIVE_PRESET_KEY])
        ?? API_PRESETS.find((p) => p.provider === saved.provider && p.model === saved.model && p.baseUrl === (saved.baseUrl ?? ''));
      let initial = saved;
      if (matched) {
        if (!Object.prototype.hasOwnProperty.call(keys, matched.id)) keys[matched.id] = saved.apiKey;
        if (matched.id === 'local-qt' && !keys[matched.id].trim()) keys[matched.id] = 'local';
        const baseUrl = matched.id === 'local-qt' && saved.baseUrl === 'http://127.0.0.1:8765/v1' ? 'http://127.0.0.1:8787/v1' : saved.baseUrl;
        initial = { ...saved, baseUrl, apiKey: keys[matched.id] };
        void chrome.storage.local.set({ [API_KEYS_KEY]: keys, [ACTIVE_PRESET_KEY]: matched.id });
      }
      initial = { ...initial, voiceId: NEURAL_VOICE_ID };
      if (initial.baseUrl !== saved.baseUrl || saved.voiceId !== NEURAL_VOICE_ID) void settingsStorage.set(initial);
      setApiKeysByPreset(keys);
      setActivePreset(matched?.id ?? null);
      setSettings(initial);
      setAutoNext(local[AUTO_NEXT_KEY] === true);
      setSettingsReady(true);
    });
    void cleanDuplicateBooks().then(refreshBooks);
  }, [refreshBooks]);

  useEffect(() => {
    void checkLocalServer();
    const interval = window.setInterval(() => void checkLocalServer(), 30000);
    const onFocus = () => void checkLocalServer();
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', onFocus); healthController.current?.abort(); };
  }, [checkLocalServer]);

  useEffect(() => () => navigationCancel.current?.(), []);
  useEffect(() => { void refreshBooks(); void refreshGlossary(); }, [player.bookKey, player.chapter?.url, refreshBooks, refreshGlossary]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el?.getAttribute('contenteditable') === 'true') return;
      if (e.code === 'Space') { e.preventDefault(); player.status === 'playing' ? player.pause() : void player.play(); }
      else if (e.code === 'ArrowLeft' && player.chapter && player.currentIndex > 0) { e.preventDefault(); player.seekTo(player.currentIndex - 1); }
      else if (e.code === 'ArrowRight' && player.chapter && player.currentIndex < player.chapter.sentences.length - 1) { e.preventDefault(); player.seekTo(player.currentIndex + 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player]);

  const saveSettings = async (next: AppSettings) => { setSettings(next); await settingsStorage.set(next); };
  const toggleAutoNext = async (value: boolean) => { setAutoNext(value); await chrome.storage.local.set({ [AUTO_NEXT_KEY]: value }); };

  const selectPreset = async (preset: ApiPreset) => {
    const keys = { ...apiKeysByPreset };
    if (!Object.prototype.hasOwnProperty.call(keys, preset.id)) keys[preset.id] = '';
    if (preset.id === 'local-qt' && !keys[preset.id].trim()) keys[preset.id] = 'local';
    setApiKeysByPreset(keys);
    setActivePreset(preset.id);
    await chrome.storage.local.set({ [API_KEYS_KEY]: keys, [ACTIVE_PRESET_KEY]: preset.id });
    await saveSettings({ ...settings, provider: preset.provider, baseUrl: preset.baseUrl, model: preset.model, apiKey: keys[preset.id], ...(preset.id === 'local-qt' ? { voiceId: NEURAL_VOICE_ID } : {}) });
  };

  const saveApiKey = async (apiKey: string) => {
    await saveSettings({ ...settings, apiKey });
    if (activePreset) {
      const keys = { ...apiKeysByPreset, [activePreset]: apiKey };
      setApiKeysByPreset(keys);
      await chrome.storage.local.set({ [API_KEYS_KEY]: keys });
    }
  };

  const applyLanServer = async (raw: string): Promise<boolean> => {
    const origin = normalizeLanServerOrigin(raw);
    if (!origin) return false;
    const keys = { ...apiKeysByPreset, 'local-qt': 'local' };
    setApiKeysByPreset(keys);
    setActivePreset('local-qt');
    await chrome.storage.local.set({ [API_KEYS_KEY]: keys, [ACTIVE_PRESET_KEY]: 'local-qt' });
    await saveSettings({
      ...settings,
      provider: 'openai',
      baseUrl: `${origin}/v1`,
      ttsBaseUrl: origin,
      model: 'ngocdang83/HachimiMT-60-QT',
      apiKey: 'local',
      voiceId: NEURAL_VOICE_ID,
    });
    return true;
  };

  const changeProvider = async (provider: AppSettings['provider']) => {
    setActivePreset(null);
    await chrome.storage.local.set({ [ACTIVE_PRESET_KEY]: null });
    await saveSettings({ ...settings, provider });
  };

  const currentBookSaved = Boolean(player.bookKey && books.some((b) => b.bookKey === player.bookKey && b.isSaved));

  const toggleCurrentBook = async () => {
    const ch = player.chapter;
    if (!ch) return;
    const key = player.bookKey || createBookKey(ch.url, ch.title);
    const book: SavedBook = books.find((b) => b.bookKey === key) ?? {
      bookKey: key, title: ch.title, lastChapterTitle: ch.title, lastChapterUrl: ch.url,
      lastSentenceIndex: player.currentIndex, isSaved: false, updatedAt: Date.now(),
    };
    await toggleSaveBook(book, !book.isSaved);
    await refreshBooks();
  };

  const continueBook = async (book: SavedBook) => {
    setActivePanel(null);
    setBookNavigationError('');
    navigationCancel.current?.();
    try {
      const tab = await getReaderTab();
      if (tab?.id === undefined) throw new Error('Không tìm thấy tab truyện đang mở. Hãy mở trang truyện rồi bấm NovelVoice từ menu Extensions.');
      const tabId = tab.id;
      if (tab.url !== book.lastChapterUrl) {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const cleanup = () => { window.clearTimeout(timeout); chrome.tabs.onUpdated.removeListener(onUpdated); if (navigationCancel.current === cancel) navigationCancel.current = null; };
          const finish = (cause?: Error) => { if (settled) return; settled = true; cleanup(); cause ? reject(cause) : resolve(); };
          const onUpdated = (id: number, change: chrome.tabs.TabChangeInfo, t: chrome.tabs.Tab) => {
            if (id === tabId && change.status === 'complete' && t.url === book.lastChapterUrl) finish();
          };
          const timeout = window.setTimeout(() => finish(new Error('Trang chưa tải xong trong 15 giây.')), 15000);
          const cancel = () => finish(new DOMException('Điều hướng đã bị hủy.', 'AbortError'));
          navigationCancel.current = cancel;
          chrome.tabs.onUpdated.addListener(onUpdated);
          void chrome.tabs.update(tabId, { url: book.lastChapterUrl }).catch((c: unknown) => finish(c instanceof Error ? c : new Error('Không thể mở chương đã lưu.')));
        });
        await new Promise((r) => window.setTimeout(r, 400));
      }
      await player.playCurrentTab();
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setBookNavigationError(cause instanceof Error ? cause.message : 'Không thể đọc tiếp truyện đã lưu.');
    }
  };

  const togglePanel = (panel: Exclude<ActivePanel, null>) => {
    const next = activePanel === panel ? null : panel;
    setActivePanel(next);
    if (next === 'books') void refreshBooks();
    if (next === 'glossary') void refreshGlossary();
  };

  return (
    <main className="app-shell h-screen flex flex-col overflow-hidden bg-[#f4f5ef] dark:bg-[#171614] text-[#252e28] dark:text-[#D9D3C7]">
      <Header
        isDark={isDark} onToggleTheme={toggleTheme} localServerOnline={localServerOnline} serverLatency={serverLatency}
        checkLocalServer={checkLocalServer} status={player.status} hasChapter={Boolean(player.chapter)}
        onCrawlAndRead={() => void player.playCurrentTab()} isBookSaved={currentBookSaved} onToggleSaveBook={() => void toggleCurrentBook()}
        booksOpen={activePanel === 'books'} onToggleBooks={() => togglePanel('books')}
        queueOpen={activePanel === 'queue'} onToggleQueue={() => togglePanel('queue')}
        glossaryOpen={activePanel === 'glossary'} onToggleGlossary={() => togglePanel('glossary')}
        settingsOpen={activePanel === 'settings'} onToggleSettings={() => togglePanel('settings')}
      />
      {activePanel === 'queue' && <ChapterQueueDrawer currentChapter={player.chapter} nextChapterUrl={player.chapter?.nextChapterUrl ?? null} autoNext={autoNext} onToggleAutoNext={toggleAutoNext} onGoToChapter={(url) => void player.goToNextChapter(url)} onClose={() => setActivePanel(null)} />}
      {activePanel === 'books' && (
        <BookshelfDrawer
          books={books} onContinueBook={continueBook} onRefreshBooks={refreshBooks} onClose={() => setActivePanel(null)}
          onRemoveBook={async (b) => { player.forgetBook(b.bookKey); await deleteBook(b.bookKey); await refreshBooks(); }}
          onRenameBook={async (b, t) => { if (t.trim()) { await renameSavedBook(b.bookKey, t.trim()); await refreshBooks(); } }}
          onTogglePinned={async (b) => { await toggleSaveBook(b, !b.isSaved); await refreshBooks(); }}
          onCleanDuplicates={async () => { const n = await cleanDuplicateBooks(); await refreshBooks(); if (n) console.info(`Removed ${n} duplicate book record(s).`); }}
        />
      )}
      {activePanel === 'glossary' && (
        <GlossaryModal
          currentBookKey={player.bookKey} currentBookTitle={books.find((b) => b.bookKey === player.bookKey)?.title} entries={glossaryEntries}
          onAddEntry={(entry) => syncGlossary(() => saveGlossaryEntry(entry))}
          onAddBatch={async (raw, bookId) => { const rules = parseGlossaryRules(raw, bookId); await syncGlossary(async () => { for (const r of rules) await saveGlossaryEntry(r); }); return rules.length; }}
          onDeleteEntry={(id) => syncGlossary(() => deleteGlossaryEntry(id))} onClose={() => setActivePanel(null)}
        />
      )}
      {activePanel === 'settings' && (
        <SettingsModal
          settings={settings} activePreset={activePreset} presets={API_PRESETS} settingsReady={settingsReady}
          localServerOnline={localServerOnline} serverError={serverError} autoNext={autoNext} skipAuthorNote={skipAuthorNote}
          onSelectPreset={selectPreset} onChangeProvider={changeProvider} onSaveApiKey={saveApiKey} onSaveSettings={saveSettings}
          onApplyLanServer={applyLanServer} onTestVoice={player.testVoice}
          onToggleAutoNext={toggleAutoNext} onToggleSkipAuthorNote={toggleSkipAuthorNote} onCheckLocalServer={checkLocalServer}
          onClearAudioCache={player.clearServerAudioCache} onClose={() => setActivePanel(null)}
        />
      )}
      <ReadingView
        status={player.status} isWaitingForTranslation={player.isWaitingForTranslation} chapter={player.chapter}
        currentIndex={player.currentIndex} isTranslating={player.isTranslating} progress={player.progress}
        error={player.error} backgroundError={player.backgroundError} bookNavigationError={bookNavigationError}
        targetLang={settings.targetLang} viewMode={readerSettings.viewMode} fontSize={readerSettings.fontSize}
        fontFamily={readerSettings.fontFamily} onChangeViewMode={readerSettings.setViewMode}
        onChangeFontSize={readerSettings.setFontSize} onChangeFontFamily={readerSettings.setFontFamily}
        onSeek={player.seekTo} onRetranslate={() => void player.playCurrentTab(true)}
        onCrawlAndRead={() => void player.playCurrentTab()} isDrawerOpen={activePanel !== null}
      />
      <PlayerControls
        status={player.status} currentIndex={player.currentIndex} totalSentences={player.chapter?.sentences.length ?? 0}
        speechRate={settings.speechRate} autoNext={autoNext} nextChapterUrl={player.chapter?.nextChapterUrl ?? null}
        sleepTimerOption={sleepTimer.selectedOption} sleepTimerFormatted={sleepTimer.formattedTime}
        onSelectSleepTimer={sleepTimer.setTimer} onPlay={() => void player.play()} onPause={player.pause}
        onStop={player.stop} onSeek={player.seekTo} onChangeRate={(rate) => void saveSettings({ ...settings, speechRate: rate })}
        onToggleAutoNext={toggleAutoNext} onGoToNextChapter={(url) => void player.goToNextChapter(url)}
      />
    </main>
  );
}
