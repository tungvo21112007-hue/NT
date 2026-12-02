import type { AppSettings, ExtractedChapter, GlossaryEntry, SentenceItem, TranslatedChapter } from './types';
import { isLocalNovelVoiceServerUrl, LOCAL_SERVER_TOKEN } from './localServer';
const RETRY_DELAYS_MS = [1500, 3000];
let currentApiKeyIndex = 0;
const abortError = () => new DOMException('Translation aborted', 'AbortError');
const throwIfAborted = (signal?: AbortSignal) => { if (signal?.aborted) throw abortError(); };
async function wait(ms: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    const done = () => signal?.removeEventListener('abort', onAbort);
    const timer = setTimeout(() => { done(); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); done(); reject(abortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
async function fetchWithRetry(url: string, options: RequestInit, signal?: AbortSignal): Promise<{ ok: boolean; status: number; body: string }> {
  const last = RETRY_DELAYS_MS.length;
  for (let retry = 0; retry <= last; retry++) {
    throwIfAborted(signal);
    const controller = new AbortController();
    const abortRequest = () => controller.abort();
    signal?.addEventListener('abort', abortRequest, { once: true });
    const timeout = setTimeout(abortRequest, 60_000);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      if (![500, 502, 503, 504].includes(res.status) || retry === last) return { ok: res.ok, status: res.status, body: await res.text() };
      await res.body?.cancel();
    } catch (error) {
      if (signal?.aborted) throw abortError();
      if (retry === last) {
        if (error instanceof DOMException && error.name === 'AbortError') throw new Error('Yêu cầu dịch hết thời gian chờ sau 60 giây.');
        throw error;
      }
    } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abortRequest); }
    await wait(RETRY_DELAYS_MS[retry], signal);
  }
  throw new Error('Không thể kết nối provider dịch.');
}
export const splitSentences = (text: string): string[] =>
  text.match(/[^.!?。！？]+[.!?。！？]+[”’"')\]]*|[^.!?。！？]+$/gu)?.map((s) => s.trim()).filter(Boolean) ?? [];
export const splitIntoSentences = (paragraphs: string[]): string[] =>
  paragraphs.flatMap((p) => { const raw = splitSentences(p); return raw.length ? raw : p.trim() ? [p.trim()] : []; });
function chunkParagraphs(paragraphs: string[]): string[][] {
  const sentences = splitIntoSentences(paragraphs);
  if (!sentences.length) return [];
  let index = Math.min(5, sentences.length);
  const chunks = [sentences.slice(0, index)];
  while (index < sentences.length) {
    const chunk: string[] = [];
    for (let chars = 0; index < sentences.length && chunk.length < 20; index++) {
      const next = sentences[index];
      if (chunk.length >= 6 && chars + next.length > 5000) break;
      chunk.push(next); chars += next.length;
    }
    chunks.push(chunk);
  }
  return chunks;
}
function responseDetail(body: string): string {
  try {
    const err = (JSON.parse(body) as { error?: unknown })?.error;
    if (typeof err === 'object' && err !== null && 'message' in err && typeof err.message === 'string') return err.message.slice(0, 180);
    if (typeof err === 'string') return err.slice(0, 180);
  } catch { /* raw body */ }
  return body.trim().slice(0, 180);
}
function extractText(provider: AppSettings['provider'], data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const d = data as Record<string, unknown>;
  if (provider === 'gemini' && Array.isArray(d.candidates)) {
    const parts: unknown = (d.candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
    return Array.isArray(parts) ? parts.map((p: { text?: unknown }) => (typeof p.text === 'string' ? p.text : '')).join('') : undefined;
  }
  if (provider === 'openai' && Array.isArray(d.choices)) {
    const content: unknown = (d.choices[0] as { message?: { content?: unknown } })?.message?.content;
    return typeof content === 'string' ? content : undefined;
  }
  const msg = d.message as { content?: unknown } | undefined;
  return typeof msg?.content === 'string' ? msg.content : undefined;
}
export const hasCjk = (text: string) => /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/u.test(text);
export const hasVietnameseDiacritics = (text: string) =>
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/iu.test(text);
export const isVietnameseText = (text: string) => !hasCjk(text) && hasVietnameseDiacritics(text);

async function requestTranslation(settings: AppSettings, glossary: GlossaryEntry[], paragraphs: string[], signal?: AbortSignal): Promise<string[]> {
  const skipTranslation = (p: string) =>
    isVietnameseText(p) || (isLocalNovelVoiceServerUrl(settings.baseUrl ?? '') && !hasCjk(p));
  const todoIdx: number[] = [];
  const todoLines: string[] = [];
  paragraphs.forEach((p, idx) => {
    if (!skipTranslation(p)) { todoIdx.push(idx); todoLines.push(p); }
  });
  if (!todoLines.length) return paragraphs;
  const model = settings.model.trim();
  if (!model) throw new Error('Chưa cấu hình model dịch.');
  const apiKeys = settings.provider === 'ollama' ? [''] : [...new Set(settings.apiKey.split(/[\n,]/u).map((k) => k.trim()).filter(Boolean))];
  if (!apiKeys.length) throw new Error('Thiếu API key cho provider đã chọn.');
  const terms = glossary.map(({ sourceTerm, targetTerm }) => `${sourceTerm} → ${targetTerm}`).join('\n');
  const system = `Dịch tiểu thuyết Trung Quốc sang tiếng Việt tự nhiên, mượt mà. Giữ đúng ngữ cảnh và xưng hô (hắn/nàng, ta/ngươi); dùng âm Hán-Việt nhất quán cho tên riêng, thuật ngữ. Giữ nguyên số đoạn; chỉ xuất bản dịch, không giải thích.${terms ? `\nThuật ngữ: ${terms}` : ''}`;
  const user = todoLines.join('\n'), messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  for (let attempt = 0; attempt < apiKeys.length; attempt++) {
    const keyIndex = (currentApiKeyIndex + attempt) % apiKeys.length, apiKey = apiKeys[keyIndex];
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    let url: string, body: string;
    if (settings.provider === 'gemini') {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.replace(/^models\//u, ''))}:generateContent?key=${encodeURIComponent(apiKey)}`;
      body = JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] });
    } else if (settings.provider === 'openai') {
      const configuredBase = settings.baseUrl?.trim() || 'https://api.openai.com/v1';
      const base = configuredBase.replace(/\/+$/u, '');
      url = base.toLowerCase().endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      headers.Authorization = `Bearer ${apiKey}`;
      if (isLocalNovelVoiceServerUrl(configuredBase)) headers['X-NovelVoice-Token'] = LOCAL_SERVER_TOKEN;
      body = JSON.stringify({ model, messages });
    } else {
      url = `${(settings.baseUrl?.trim() || 'http://localhost:11434').replace(/\/+$/, '')}/api/chat`;
      body = JSON.stringify({ model, stream: false, messages });
    }
    const res = await fetchWithRetry(url, { method: 'POST', headers, body }, signal);
    if (!res.ok) {
      const detail = responseDetail(res.body) || (res.status === 401 ? 'API key không hợp lệ.' : res.status === 403 ? 'API key không có quyền truy cập.' : res.status === 429 ? 'Đã chạm giới hạn tần suất.' : `HTTP ${res.status}`);
      if ([401, 403, 429].includes(res.status) && attempt + 1 < apiKeys.length) { currentApiKeyIndex = (keyIndex + 1) % apiKeys.length; continue; }
      throw new Error(`Yêu cầu dịch thất bại (${res.status} - model: ${model}): ${detail}`);
    }
    currentApiKeyIndex = keyIndex;
    const text = extractText(settings.provider, JSON.parse(res.body));
    if (text === undefined) throw new Error('Phản hồi từ provider không có nội dung bản dịch hợp lệ.');
    const lines = text.split(/\r?\n/u).map((l) => l.replace(/^\s*\d+[.)]\s*/u, '').trim()).filter(Boolean);
    if (lines.length !== todoLines.length) console.warn(`Translator: nhận ${lines.length} đoạn dịch cho ${todoLines.length} đoạn nguồn.`);
    const merged = [...paragraphs];
    todoIdx.forEach((origIdx, i) => { merged[origIdx] = lines[i] ?? paragraphs[origIdx]; });
    return merged;
  }
  throw new Error('Không còn API key khả dụng.');
}
export const translateParagraphs = (paragraphs: string[], settings: Partial<AppSettings> = {}, glossary: GlossaryEntry[] = [], signal?: AbortSignal): Promise<string[]> =>
  requestTranslation({
    provider: settings.provider ?? 'ollama', apiKey: settings.apiKey ?? '', model: settings.model ?? '',
    targetLang: settings.targetLang ?? 'vi', speechRate: settings.speechRate ?? 1,
    baseUrl: settings.baseUrl, ttsBaseUrl: settings.ttsBaseUrl, voiceId: settings.voiceId,
  }, glossary, paragraphs, signal);
export async function translateChapter(
  chapter: ExtractedChapter, settings: AppSettings, glossary: GlossaryEntry[],
  onProgress?: (done: number, total: number) => void,
  onChunkTranslated?: (items: SentenceItem[], progress: { chunkIndex: number; totalChunks: number }) => void,
  signal?: AbortSignal, startSentenceId = 0,
): Promise<TranslatedChapter> {
  const chunks = chunkParagraphs(chapter.paragraphs), sentences: SentenceItem[] = [];
  for (const [chunkIndex, chunk] of chunks.entries()) {
    throwIfAborted(signal);
    let translated: string[] = [];
    for (let attempt = 0; ; attempt++) {
      throwIfAborted(signal);
      try { translated = await requestTranslation(settings, glossary, chunk, signal); break; } catch (err) {
        if (signal?.aborted) throw err;
        console.warn(`[NovelVoice Translator] Batch ${chunkIndex + 1}/${chunks.length} attempt ${attempt + 1} failed:`, err);
        if (attempt >= 2) { console.error(`[NovelVoice Translator] Batch ${chunkIndex + 1}/${chunks.length} failed after 3 attempts:`, err); throw err; }
        await wait(1000 * (attempt + 1), signal);
      }
    }
    throwIfAborted(signal);
    const items: SentenceItem[] = [];
    const push = (original: string, text: string) => items.push({ id: startSentenceId + sentences.length + items.length, original, translated: text });
    chunk.forEach((src, index) => {
      const translation = translated[index] ?? '', sourceSentences = splitSentences(src), targets = splitSentences(translation);
      if (targets.length) targets.forEach((text, i) => push(sourceSentences[i] ?? src, text));
      else push(src, translation.trim());
    });
    sentences.push(...items);
    onProgress?.(chunkIndex + 1, chunks.length);
    onChunkTranslated?.(items, { chunkIndex, totalChunks: chunks.length });
  }
  throwIfAborted(signal);
  return { url: chapter.url, title: chapter.title, sentences, nextChapterUrl: chapter.nextChapterUrl, translatedAt: Date.now() };
}
