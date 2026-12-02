import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { chapterStorage, getBook, glossaryStorage, upsertBookProgress } from '../../core/storage';
import { createBookKey } from '../../core/bookKey';
import { hasCjk, hasVietnameseDiacritics, isVietnameseText, splitIntoSentences, translateChapter } from '../../core/translator';
import { NeuralTTSPlayer } from '../../core/tts/neuralTts';
import { getPrefetchedChapter, prefetchNextChapter, type PrefetchedChapter } from '../../core/chapterPrefetcher';
import { applyGlossary, getGlossaryEntries } from '../../core/glossary';
import { prepareForTts } from '../../core/textProcessor';
import { localNovelVoiceServerOrigin } from '../../core/localServer';
import { getReaderTab, rememberReaderTab } from '../../platform/readerTab';
import type { AppSettings, ExtensionMessage, ExtractedChapter, SavedBook, SentenceItem, TranslatedChapter } from '../../core/types';

export type PlayerStatus = 'idle' | 'extracting' | 'translating' | 'playing' | 'paused' | 'error';
export interface SleepTimerHandlers { checkSentenceBoundary: () => boolean; checkChapterBoundary: () => boolean; }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const errMsg = (e: unknown, fallback = '') => (e instanceof Error ? e.message : fallback);
const DEFAULT_VOICE = 'vi-VN-Piper-NgocHuyen' as const;

async function navigateOrOpenTab(targetTabId: number | null, url: string): Promise<number> {
  if (targetTabId !== null) {
    const tab = await chrome.tabs.get(targetTabId).catch(() => null);
    if (tab?.id !== undefined) { await chrome.tabs.update(tab.id, { url }).catch(() => undefined); rememberReaderTab(tab.id); return tab.id; }
  }
  const id = (await chrome.tabs.create({ url, active: false })).id || 0;
  rememberReaderTab(id);
  return id;
}

function resolveAbsoluteUrl(targetUrl: string, baseUrl?: string): string {
  try { return new URL(targetUrl, baseUrl || window.location.href).href; } catch { return targetUrl; }
}

export function useAudioQueue(
  settings: AppSettings, autoNext: boolean,
  sleepTimer?: RefObject<SleepTimerHandlers | undefined> | SleepTimerHandlers, skipAuthorNote = true,
) {
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [isWaitingForTranslation, setIsWaitingForTranslation] = useState(false);
  const [chapter, setChapter] = useState<TranslatedChapter | null>(null);
  const [bookKey, setBookKey] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState('');
  const [backgroundError, setBackgroundError] = useState('');
  const [edgeFallbackSuggested, setEdgeFallbackSuggested] = useState(false);
  const r = useRef({
    neural: new NeuralTTSPlayer(), chapter: null as TranslatedChapter | null,
    playSessionId: 0, processId: 0, translationCtrl: null as AbortController | null,
    translationActive: false, translationComplete: false, prefetchedUrl: null as string | null,
    paused: false, sentences: [] as SentenceItem[], currentBook: null as SavedBook | null,
    currentIndex: 0, progressTimer: null as number | null,
    novelTabId: null as number | null, fallbackTabId: null as number | null,
    consecutiveTtsErrors: 0, chapterAbort: null as AbortController | null,
    prefetchQueue: [] as number[], activePrefetchCount: 0, isPlayingLoopActive: false,
    options: { settings, autoNext, skipAuthorNote },
  }).current;
  r.options = { settings, autoNext, skipAuthorNote };
  useEffect(() => {
    r.neural.setBaseUrl(localNovelVoiceServerOrigin(settings.ttsBaseUrl || settings.baseUrl));
    r.neural.setPlaybackRate(settings.speechRate || 1.0);
    r.neural.setVoice(settings.ttsVoice || DEFAULT_VOICE);
  }, [r, settings.baseUrl, settings.speechRate, settings.ttsBaseUrl, settings.ttsVoice]);

  const setIndex = (i: number) => { r.currentIndex = i; setCurrentIndex(i); };
  const sentenceText = (i: number) => r.sentences[i]?.translated?.trim() || '';
  const fail = (cause: unknown, fallback: string) => { setError(errMsg(cause, fallback)); setStatus('error'); };
  const nextChapterOpts = () => { const { apiKey, baseUrl, model, provider } = r.options.settings; return { apiKey, baseUrl, model, provider }; };

  const persistProgress = useCallback((index: number, immediate = false) => {
    const book = r.currentBook;
    if (!book) return;
    const updated = { ...book, lastSentenceIndex: index, updatedAt: Date.now() };
    r.currentBook = updated;
    if (r.progressTimer !== null) window.clearTimeout(r.progressTimer);
    const save = () => {
      r.progressTimer = null;
      void getBook(updated.bookKey).then((latest) => upsertBookProgress({ ...updated, title: latest?.title ?? updated.title })).catch(() => undefined);
    };
    if (immediate) save(); else r.progressTimer = window.setTimeout(save, 2500);
  }, [r]);
  useEffect(() => {
    r.neural.setOnExternalPause(() => {
      if (r.paused) return;
      r.paused = true;
      persistProgress(r.currentIndex, true);
      setStatus('paused');
    });
    return () => r.neural.setOnExternalPause(null);
  }, [persistProgress, r]);
  const cancelActive = useCallback(() => {
    persistProgress(r.currentIndex, true);
    r.playSessionId++; r.processId++; r.prefetchedUrl = null;
    r.chapterAbort?.abort(); r.chapterAbort = null;
    r.prefetchQueue = []; r.activePrefetchCount = 0;
    r.neural.clearCache(); r.neural.stop();
    r.translationCtrl?.abort(); r.translationCtrl = null;
    r.translationActive = false; r.translationComplete = false;
    r.paused = false; r.consecutiveTtsErrors = 0;
    setIsTranslating(false); setIsWaitingForTranslation(false);
  }, [persistProgress, r]);
  useEffect(() => () => {
    if (r.progressTimer !== null) window.clearTimeout(r.progressTimer);
    persistProgress(r.currentIndex, true); cancelActive();
  }, [cancelActive, persistProgress, r]);

  const pumpPrefetch = useCallback(() => {
    const signal = r.chapterAbort?.signal;
    if (signal?.aborted || r.paused) return;
    const maxConc = 2;
    while (r.activePrefetchCount < maxConc && r.prefetchQueue.length > 0) {
      const nextIdx = r.prefetchQueue.shift();
      if (nextIdx === undefined) break;
      const raw = sentenceText(nextIdx);
      if (!raw || r.neural.hasCached(nextIdx)) continue;
      const text = prepareForTts(raw, DEFAULT_VOICE);
      if (!text) continue;
      r.activePrefetchCount++;
      void r.neural.fetchSentenceAudio(nextIdx, text, signal)
        .then((url) => { if (url && !signal?.aborted && nextIdx === r.currentIndex + 1) r.neural.preloadUrl(url); })
        .finally(() => { r.activePrefetchCount = Math.max(0, r.activePrefetchCount - 1); pumpPrefetch(); });
    }
  }, [r]);

  const prefetchUpcoming = useCallback((fromIndex: number) => {
    if (!r.chapterAbort || r.chapterAbort.signal.aborted) r.chapterAbort = new AbortController();
    const nextCached = r.neural.getCachedUrl(fromIndex + 1);
    if (nextCached) r.neural.preloadUrl(nextCached);
    const voice = r.options.settings.ttsVoice;
    let buffered = 0, available = 0, aheadCount = 0;
    for (let ahead = 1; ahead <= 8; ahead++) {
      const idx = fromIndex + ahead;
      if (idx >= r.sentences.length) break;
      aheadCount++;
      const dur = r.neural.estimateDurationSeconds(sentenceText(idx));
      buffered += dur;
      if (r.neural.hasCached(idx)) available += dur;
      else if (!r.prefetchQueue.includes(idx)) r.prefetchQueue.push(idx);
      if (buffered >= 15 && ahead >= 3) break;
    }
    if (aheadCount >= 2 && available < 5.0) console.warn(`[AudioQueue] Buffer underrun warning: only ${available.toFixed(1)}s ahead cached (< 5s).`);
    const batchTexts: string[] = [];
    for (let idx = fromIndex + 1; idx < Math.min(r.sentences.length, fromIndex + 10); idx++) {
      const clean = sentenceText(idx) && prepareForTts(sentenceText(idx), voice);
      if (clean) batchTexts.push(clean);
    }
    if (batchTexts.length > 0) r.neural.prefetchBatch(batchTexts, r.chapterAbort.signal);
    pumpPrefetch();
  }, [pumpPrefetch, r]);

  const playSequential = useCallback(async (startIndex: number, targetChapter: TranslatedChapter) => {
    const sessionId = ++r.playSessionId;
    const stale = () => sessionId !== r.playSessionId;
    const waitWhilePaused = async () => { while (r.paused && !stale()) await sleep(100); };
    const haltPaused = (soft: boolean) => { r.paused = true; soft ? r.neural.pause() : r.neural.stop(); setStatus('paused'); };
    const getSleepH = () => sleepTimer && ('current' in sleepTimer ? sleepTimer.current : sleepTimer);
    const signal = () => r.chapterAbort?.signal;
    let index = startIndex;
    r.paused = false; r.consecutiveTtsErrors = 0; r.isPlayingLoopActive = true;
    setStatus('playing'); setIsWaitingForTranslation(false); setError('');
    try {
      while (!stale()) {
        await waitWhilePaused();
        if (stale()) return;
        if (index < r.sentences.length) {
          const rawText = sentenceText(index);
          if (!rawText && (r.translationActive || !r.translationComplete)) {
            setIsWaitingForTranslation(true); setIndex(index); await sleep(150); continue;
          }
          setIsWaitingForTranslation(false); setIndex(index); persistProgress(index);
          const cleanText = rawText ? prepareForTts(rawText, DEFAULT_VOICE) : '';
          if (cleanText) {
            const rate = r.options.settings.speechRate || 1.0, charLen = cleanText.length;
            const fetchAudio = () => r.neural.fetchSentenceAudio(index, cleanText, signal());
            let audioUrl = await fetchAudio();
            if (stale()) return;
            await waitWhilePaused();
            if (stale()) return;
            let played = false, lastPlayError = '';
            const tryPlay = async (url: string, label: string, beforeAwait?: () => void) => {
              try {
                const p = r.neural.playUrl(url, signal(), rate, charLen);
                beforeAwait?.(); played = await p;
              } catch (err) {
                lastPlayError = errMsg(err) || String(err);
                console.warn(`[AudioQueue] ${label} error:`, lastPlayError); played = false;
              }
            };
            if (audioUrl) await tryPlay(audioUrl, 'playUrl', () => prefetchUpcoming(index));
            else prefetchUpcoming(index);
            if (!played && !r.paused && !stale() && !signal()?.aborted) {
              r.neural.invalidateCacheEntry(index); audioUrl = await fetchAudio();
              if (stale()) return;
              if (audioUrl && !r.paused) await tryPlay(audioUrl, 'playUrl retry');
            }
            if (played) r.consecutiveTtsErrors = 0;
            else if (!r.paused && !stale()) {
              if (/not\s*allowed|NotAllowedError/iu.test(lastPlayError)) {
                setError('Trình duyệt chặn tự phát âm thanh. Hãy bấm ▶ để phát tiếp.');
                haltPaused(false); return;
              }
              r.consecutiveTtsErrors++;
              if (r.consecutiveTtsErrors >= 3) {
                const reason = lastPlayError || r.neural.getLastError();
                setError(reason ? `Lỗi TTS (${reason}). Tạm dừng.` : 'Lỗi kết nối TTS liên tiếp 3 câu. Tạm dừng.');
                haltPaused(false); return;
              }
            }
          } else { prefetchUpcoming(index); await sleep(250); }
          if (stale()) return;
          index++;
          if (index < r.sentences.length) { setIndex(index); persistProgress(index); }
          if (getSleepH()?.checkSentenceBoundary()) { haltPaused(true); return; }
          const total = r.sentences.length, nextUrl = targetChapter.nextChapterUrl;
          if (nextUrl && r.prefetchedUrl !== nextUrl && total > 0 && (index >= Math.floor(total * 0.7) || total - index <= 5)) {
            r.prefetchedUrl = nextUrl; void prefetchNextChapter(nextUrl, nextChapterOpts());
          }
          continue;
        }
        if (r.translationActive || !r.translationComplete) { setIsWaitingForTranslation(true); await sleep(200); continue; }
        setIsWaitingForTranslation(false); break;
      }
      if (stale()) return;
      if (getSleepH()?.checkChapterBoundary()) { haltPaused(true); return; }
      setStatus('idle');
      const nextUrlRaw = r.chapter?.nextChapterUrl || targetChapter.nextChapterUrl;
      if (r.translationComplete && r.options.autoNext && nextUrlRaw) {
        const nextUrl = resolveAbsoluteUrl(nextUrlRaw, r.chapter?.url || targetChapter.url);
        if (!stale()) await transitionToChapter(nextUrl);
      }
    } catch (cause) {
      if (stale()) return;
      r.neural.stop(); fail(cause, 'Lỗi phát âm thanh.');
    } finally { if (!stale()) r.isPlayingLoopActive = false; }
  }, [persistProgress, prefetchUpcoming, r, sleepTimer]);

  const loadAndTranslateChapter = useCallback(async (
    extracted: ExtractedChapter, initialSentences: SentenceItem[] = [], initialTranslated: string[] = [], force = false,
  ) => {
    const id = r.processId, key = createBookKey(extracted.url, extracted.bookTitle, extracted.bookId);
    const existingBook = await getBook(key);
    if (id !== r.processId) return;
    const resumeIndex = existingBook?.lastChapterUrl === extracted.url ? existingBook.lastSentenceIndex : 0;
    const book: SavedBook = {
      bookKey: key, title: existingBook?.title || extracted.bookTitle || extracted.title,
      bookTitle: extracted.bookTitle, bookId: extracted.bookId, lastChapterTitle: extracted.title,
      lastChapterUrl: extracted.url, lastSentenceIndex: resumeIndex,
      isSaved: existingBook?.isSaved ?? false, updatedAt: Date.now(),
    };
    r.currentBook = book; setBookKey(key); setIndex(resumeIndex);
    await upsertBookProgress(book);
    if (id !== r.processId) return;
    const bookGlossary = await getGlossaryEntries(key);
    if (id !== r.processId) return;
    if (!force) {
      const cached = await chapterStorage.get(extracted.url);
      if (id !== r.processId) return;
      if (cached) {
        let healed = false;
        const processed = cached.sentences.map((s) => {
          let base = s.translated;
          if (isVietnameseText(s.original) && s.translated !== s.original) {
            healed = true; base = s.original;
          } else if (hasVietnameseDiacritics(s.original) && hasCjk(s.original)) {
            const tail = s.original.replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/gu, '').trim();
            if (tail.length >= 6 && !s.translated.includes(tail.slice(0, Math.min(12, tail.length)))) {
              healed = true; base = s.original;
            }
          }
          return { ...s, translated: applyGlossary(base, bookGlossary) };
        });
        const processedChap = { ...cached, sentences: processed };
        if (healed) void chapterStorage.put(processedChap).catch(() => undefined);
        r.sentences = processed; r.translationComplete = true; r.chapter = processedChap;
        setChapter(processedChap); setProgress({ done: 0, total: 0 });
        await playSequential(resumeIndex, processedChap); return;
      }
    }
    const controller = new AbortController();
    const aborted = () => id !== r.processId || controller.signal.aborted;
    r.translationCtrl = controller; r.translationActive = true; r.translationComplete = false;
    setIsTranslating(true); setStatus('translating');
    const allSentences = initialSentences.length > 0
      ? initialSentences
      : splitIntoSentences(extracted.paragraphs).map((orig, idx) => ({ id: idx, original: orig, translated: '' }));
    for (let i = 0; i < initialTranslated.length && i < allSentences.length; i++) {
      allSentences[i].translated = applyGlossary(initialTranslated[i], bookGlossary);
    }
    r.sentences = allSentences;
    const partialChap: TranslatedChapter = {
      url: extracted.url, title: extracted.title, sentences: allSentences,
      nextChapterUrl: extracted.nextChapterUrl, translatedAt: Date.now(),
    };
    r.chapter = partialChap; setChapter(partialChap);
    if (initialTranslated.length > 0) void playSequential(0, partialChap);
    const glossary = await glossaryStorage.list(extracted.siteKey);
    if (aborted()) return;
    try {
      const translated = await translateChapter(
        extracted, r.options.settings, glossary, undefined,
        (items, chunkProgress) => {
          if (aborted()) return;
          const updated = [...r.sentences];
          for (const it of items) {
            const cleaned = { ...it, translated: applyGlossary(it.translated, bookGlossary) };
            if (cleaned.id < updated.length) updated[cleaned.id] = cleaned; else updated.push(cleaned);
          }
          r.sentences = updated;
          setChapter((c) => (c ? { ...c, sentences: updated } : { ...partialChap, sentences: updated }));
          setProgress({ done: chunkProgress.chunkIndex + 1, total: chunkProgress.totalChunks });
          prefetchUpcoming(r.currentIndex);
          if (chunkProgress.chunkIndex === 0 && initialTranslated.length === 0) void playSequential(resumeIndex, partialChap);
        },
        controller.signal, initialTranslated.length,
      );
      if (aborted()) return;
      const cleanTranslated = { ...translated, sentences: r.sentences };
      void chapterStorage.put(cleanTranslated).catch(() => undefined);
      r.translationCtrl = null; r.translationActive = false; r.translationComplete = true;
      r.chapter = cleanTranslated; setChapter(cleanTranslated); setIsTranslating(false);
    } catch (cause) {
      if (aborted()) return;
      r.translationActive = false; setIsTranslating(false);
      const msg = errMsg(cause, 'Lỗi khi dịch chương.');
      setBackgroundError(msg);
      if (r.sentences.length === 0) fail(cause, 'Lỗi khi dịch chương.');
    }
  }, [playSequential, prefetchUpcoming, r]);

  const resetForProcess = () => {
    cancelActive(); setError(''); setBackgroundError('');
    setProgress({ done: 0, total: 0 }); setChapter(null); r.sentences = [];
  };
  const processTab = useCallback(async (tabId: number, force = false) => {
    resetForProcess(); r.novelTabId = tabId; rememberReaderTab(tabId); setStatus('extracting');
    try {
      const response = await chrome.runtime.sendMessage<ExtensionMessage>({
        type: 'EXTRACT_CHAPTER', tabId, options: { skipAuthorNote: r.options.skipAuthorNote },
      });
      if (!response || typeof response !== 'object') {
        throw new Error('Không nhận được phản hồi từ trang truyện. Hãy tải lại tab truyện trên Safari rồi thử lại.');
      }
      if (response.type === 'EXTRACT_CHAPTER_ERROR') throw new Error(response.error);
      if (response.type !== 'EXTRACT_CHAPTER_RESULT') throw new Error('Không nhận được nội dung chương.');
      const extracted = response.chapter;
      if (extracted.nextChapterUrl) extracted.nextChapterUrl = resolveAbsoluteUrl(extracted.nextChapterUrl, extracted.url);
      await loadAndTranslateChapter(extracted, [], [], force);
    } catch (cause) { fail(cause, 'Không thể cào hoặc dịch chương.'); }
  }, [cancelActive, loadAndTranslateChapter, r]);
  const processPrefetched = useCallback(async (prefetched: PrefetchedChapter) => {
    resetForProcess();
    let siteKey = ''; try { siteKey = new URL(prefetched.url).hostname; } catch { siteKey = ''; }
    const extracted: ExtractedChapter = {
      url: prefetched.url, title: prefetched.title, paragraphs: prefetched.sentences,
      nextChapterUrl: prefetched.nextUrl ? resolveAbsoluteUrl(prefetched.nextUrl, prefetched.url) : null,
      siteKey, extractedAt: prefetched.fetchedAt,
    };
    const initialSentences = prefetched.sentences.map((orig, idx) => ({ id: idx, original: orig, translated: '' }));
    await loadAndTranslateChapter(extracted, initialSentences, prefetched.translatedSentences || []);
  }, [cancelActive, loadAndTranslateChapter, r]);
  const transitionToChapter = useCallback(async (nextUrlRaw: string) => {
    const nextUrl = resolveAbsoluteUrl(nextUrlRaw, r.chapter?.url);
    try {
      let prefetched = getPrefetchedChapter(nextUrl);
      if (!prefetched) {
        setStatus('translating');
        prefetched = await prefetchNextChapter(nextUrl, { ...nextChapterOpts(), chapterBaseUrl: r.chapter?.url }).catch(() => null);
      }
      if (prefetched) { await processPrefetched(prefetched); return; }
      const targetTabId = await navigateOrOpenTab(r.fallbackTabId ?? r.novelTabId, nextUrl);
      r.fallbackTabId = targetTabId; r.novelTabId = targetTabId;
      await sleep(400); await processTab(targetTabId);
    } catch (err) { fail(err, 'Lỗi khi chuyển chương.'); }
  }, [processPrefetched, processTab, r]);
  const play = useCallback(async () => {
    r.neural.unlock();
    if (status === 'paused') {
      r.paused = false; setStatus('playing'); prefetchUpcoming(r.currentIndex);
      if (r.neural.hasActivePlayback()) { r.neural.resume(); return; }
      if (!r.isPlayingLoopActive && chapter && r.sentences.length) void playSequential(r.currentIndex, chapter);
      return;
    }
    if (status === 'playing' || r.isPlayingLoopActive) return;
    if (chapter && r.sentences.length) await playSequential(r.currentIndex, chapter);
  }, [chapter, playSequential, prefetchUpcoming, r, status]);

  const pause = useCallback(() => { r.paused = true; r.neural.pause(); persistProgress(r.currentIndex, true); setStatus('paused'); }, [persistProgress, r]);
  const stop = useCallback(() => { cancelActive(); setStatus('idle'); }, [cancelActive]);
  const seekTo = useCallback((index: number) => {
    if (!chapter || index < 0 || index >= r.sentences.length) return;
    r.neural.unlock(); r.consecutiveTtsErrors = 0; r.playSessionId++;
    r.chapterAbort?.abort(); r.chapterAbort = new AbortController();
    r.prefetchQueue = []; r.activePrefetchCount = 0;
    r.neural.abortAllFetches(); r.neural.stop(); r.paused = false;
    setIndex(index); persistProgress(index, true); void playSequential(index, chapter);
  }, [chapter, persistProgress, playSequential, r]);
  const forgetBook = useCallback((key: string) => { if (r.currentBook?.bookKey === key) { r.currentBook = null; setBookKey(''); } }, [r]);
  const playCurrentTab = useCallback(async (force = false) => {
    r.neural.unlock();
    try {
      const tab = await getReaderTab();
      if (tab?.id === undefined) throw new Error('Không tìm thấy tab truyện đang mở. Hãy mở trang truyện rồi bấm NovelVoice từ menu Extensions.');
      r.novelTabId = tab.id; await processTab(tab.id, force);
    } catch (cause) { fail(cause, 'Không thể xử lý tab hiện tại.'); }
  }, [processTab, r]);
  const goToNextChapter = useCallback(async (url: string) => { r.neural.unlock(); await transitionToChapter(resolveAbsoluteUrl(url, r.chapter?.url)); }, [r, transitionToChapter]);
  const reloadGlossary = useCallback(async () => {
    if (!bookKey || !chapter || r.sentences.length === 0) return;
    const glossary = await getGlossaryEntries(bookKey);
    const updated = r.sentences.map((s) => ({ ...s, translated: applyGlossary(s.translated, glossary) }));
    r.sentences = updated; setChapter((prev) => (prev ? { ...prev, sentences: updated } : null));
  }, [bookKey, chapter, r]);
  const dismissEdgeFallback = useCallback(() => setEdgeFallbackSuggested(false), []);
  const clearServerAudioCache = useCallback(async () => r.neural.clearServerAudioCache(), [r]);
  const testVoice = useCallback(async (): Promise<string | null> => {
    r.neural.unlock();
    try {
      const url = await r.neural.fetchSentenceAudio(-1, 'Xin chào, đây là giọng đọc Ngọc Huyền.');
      if (!url) return r.neural.getLastError() || 'Không nhận được audio từ server TTS.';
      await r.neural.playUrl(url, undefined, r.options.settings.speechRate || 1.0);
      return null;
    } catch (err) {
      return errMsg(err) || 'Không phát được âm thanh thử.';
    }
  }, [r]);

  return {
    status, isWaitingForTranslation, chapter, bookKey, currentIndex, progress, isTranslating,
    error, backgroundError, edgeFallbackSuggested, dismissEdgeFallback, clearServerAudioCache, testVoice,
    play, pause, stop, seekTo, playCurrentTab, goToNextChapter, forgetBook, reloadGlossary,
  };
}
