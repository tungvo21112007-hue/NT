import { TEXT_PROCESSOR_VERSION } from '../textProcessor';
import { LOCAL_SERVER_TOKEN } from '../localServer';
import type { TtsVoiceId } from '../types';

export const PIPER_NGOCHUYEN_VOICE_ID = 'vi-VN-Piper-NgocHuyen' as const;
export const PIPER_NGOCHUYEN_VOICE_NAME = 'Piper Ngọc Huyền (Offline mượt — Nữ đọc truyện)';
export const NEURAL_VOICE_ID = PIPER_NGOCHUYEN_VOICE_ID;
export const NEURAL_VOICE_NAME = PIPER_NGOCHUYEN_VOICE_NAME;

const DEFAULT_TTS_URL = 'http://127.0.0.1:8787';
const LRU_CAPACITY = 60;
const SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

type AudioEl = HTMLAudioElement & { preservesPitch?: boolean };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const revoke = (url: string) => {
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
};

export class NeuralTTSPlayer {
  private readonly slots: [AudioEl, AudioEl] = [new Audio(), new Audio()];
  private activeSlot: 0 | 1 = 0;
  private cancelActive: (() => void) | null = null;
  private rate = 1.0;
  private baseUrl = DEFAULT_TTS_URL;
  private voice: TtsVoiceId = PIPER_NGOCHUYEN_VOICE_ID;
  private unlocked = false;
  private readonly sessionId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  private epoch = 1;
  private readonly stats: Record<string, { chars: number; secs: number }> = {};
  private readonly lru = new Map<number, string>();
  private readonly inFlight = new Map<number, Promise<string | null>>();
  private readonly controllers = new Set<AbortController>();
  private readonly prefetched = new Set<string>();
  private generation = 0;
  private lastError: string | null = null;
  private internalPause = false;
  private onExternalPause: (() => void) | null = null;

  getLastError(): string | null {
    return this.lastError;
  }

  setOnExternalPause(cb: (() => void) | null): void {
    this.onExternalPause = cb;
  }

  hasActivePlayback(): boolean {
    return Boolean(this.cancelActive && this.active.src);
  }

  constructor() {
    for (const el of this.slots) {
      el.playbackRate = 1.0;
      el.preservesPitch = true;
      el.preload = 'auto';
    }
  }

  private get active(): AudioEl {
    return this.slots[this.activeSlot];
  }

  private get standby(): AudioEl {
    return this.slots[this.activeSlot === 0 ? 1 : 0];
  }

  /** POST JSON to the local daemon with the shared auth token. */
  private post(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
    return fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NovelVoice-Token': LOCAL_SERVER_TOKEN },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  }

  private payload(extra: object) {
    return {
      voice: this.voice,
      speed: 1.0,
      session_id: this.sessionId,
      epoch: this.epoch,
      text_version: TEXT_PROCESSOR_VERSION,
      ...extra,
    };
  }

  /** Unlock both audio elements synchronously inside a user gesture. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    for (const el of this.slots) {
      if ((this.cancelActive && el === this.active) || el.src) continue;
      const reset = () => {
        el.muted = false;
        el.volume = 1.0;
      };
      try {
        el.src = SILENT_WAV;
        el.muted = true;
        void el
          .play()
          .then(() => {
            el.pause();
            reset();
            if (el.src === SILENT_WAV) {
              el.removeAttribute('src');
              el.load();
            }
          })
          .catch(reset);
      } catch {
        reset();
      }
    }
  }

  setBaseUrl(url?: string): void {
    const normalized = url?.trim().replace(/\/+$/, '');
    if (normalized && this.baseUrl !== normalized) {
      this.baseUrl = normalized;
      this.prefetched.clear();
    }
  }

  setVoice(voice?: TtsVoiceId): void {
    if (voice && this.voice !== voice) {
      this.voice = voice;
      this.prefetched.clear();
      this.clearCache();
      this.bumpEpoch();
    }
  }

  setPlaybackRate(rate: number): void {
    this.rate = Number.isFinite(rate) && rate > 0 ? rate : 1.0;
    for (const el of this.slots) {
      el.playbackRate = this.rate;
      el.preservesPitch = true;
    }
  }

  /** Advance epoch so the daemon drops stale prefetch jobs. */
  bumpEpoch(): number {
    this.epoch++;
    void this.post('/v1/audio/epoch', { session_id: this.sessionId, epoch: this.epoch }).catch(() => undefined);
    return this.epoch;
  }

  async warmupPiper(): Promise<void> {
    await this.post('/v1/audio/warmup-piper', undefined).catch(() => undefined);
  }

  async clearServerAudioCache(): Promise<{ cleared_ram_bytes: number; cleared_disk_bytes: number } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/audio/cache`, { method: 'DELETE', headers: { 'X-NovelVoice-Token': LOCAL_SERVER_TOKEN } });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  estimateDurationSeconds(text: string): number {
    if (!text) return 0;
    const s = this.stats[this.voice];
    const charsPerSec = s && s.secs > 0 ? (s.chars + 1500) / (s.secs + 100) : 15;
    return text.length / Math.max(5, charsPerSec);
  }

  recordActualDuration(chars: number, secs: number): void {
    if (chars <= 5 || secs <= 0.5 || !Number.isFinite(secs)) return;
    const s = (this.stats[this.voice] ??= { chars: 0, secs: 0 });
    if (s.chars > 50000) {
      s.chars /= 2;
      s.secs /= 2;
    }
    s.chars += chars;
    s.secs += secs;
  }

  hasCached(index: number): boolean {
    return this.lru.has(index);
  }

  getCachedUrl(index: number): string | undefined {
    return this.lru.get(index);
  }

  invalidateCacheEntry(index: number): void {
    const url = this.lru.get(index);
    if (url) {
      this.lru.delete(index);
      revoke(url);
    }
  }

  putCache(index: number, url: string): void {
    const old = this.lru.get(index);
    if (old && old !== url) revoke(old);
    this.lru.delete(index);
    while (this.lru.size >= LRU_CAPACITY) {
      const oldest = this.lru.keys().next().value;
      if (oldest === undefined) break;
      revoke(this.lru.get(oldest)!);
      this.lru.delete(oldest);
    }
    this.lru.set(index, url);
  }

  preloadUrl(url: string): void {
    if (!url || this.standby.src === url) return;
    try {
      const el = this.standby;
      el.pause();
      el.src = url;
      el.preload = 'auto';
      el.load();
    } catch {
      /* ignore */
    }
  }

  prefetchBatch(texts: string[], signal?: AbortSignal): void {
    if (signal?.aborted) return;
    const inputs: string[] = [];
    for (const raw of texts) {
      const t = raw.trim();
      if (!t || this.prefetched.has(t)) continue;
      this.prefetched.add(t);
      inputs.push(t);
      if (inputs.length >= 40) break;
    }
    if (this.prefetched.size > 2000) this.prefetched.clear();
    if (!inputs.length) return;

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    this.controllers.add(controller);
    void this.post('/v1/audio/prefetch', this.payload({ inputs }), controller.signal)
      .catch(() => undefined)
      .finally(() => {
        signal?.removeEventListener('abort', onAbort);
        this.controllers.delete(controller);
      });
  }

  async fetchSentenceAudio(index: number, text: string, signal?: AbortSignal, voiceOverride?: TtsVoiceId): Promise<string | null> {
    if (signal?.aborted || !text) return null;
    const hit = this.lru.get(index);
    if (hit) {
      this.lru.delete(index);
      this.lru.set(index, hit);
      return hit;
    }
    const pending = this.inFlight.get(index);
    if (pending) return pending;

    const gen = this.generation;
    const voice = voiceOverride || this.voice;
    const stale = () => !!signal?.aborted || gen !== this.generation;

    const run = async (): Promise<string | null> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (stale()) return null;
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        signal?.addEventListener('abort', onAbort, { once: true });
        this.controllers.add(controller);
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const res = await this.post('/v1/audio/speech', this.payload({ input: text, voice }), controller.signal);
          if (res.status === 204) return null;
          if (!res.ok) {
            this.lastError = `HTTP ${res.status} (${this.baseUrl})`;
            if (attempt === 0 && !stale()) {
              await sleep(120);
              continue;
            }
            return null;
          }
          const buf = await res.arrayBuffer();
          if (!buf.byteLength || stale()) return null;
          this.lastError = null;
          const type = res.headers.get('content-type') || 'audio/wav';
          const url = URL.createObjectURL(new Blob([buf], { type }));
          if (stale()) {
            revoke(url);
            return null;
          }
          this.putCache(index, url);
          return url;
        } catch (err) {
          if (stale()) return null;
          this.lastError = `${err instanceof Error ? err.message : String(err)} (${this.baseUrl})`;
          if (attempt === 0) {
            await sleep(120);
            continue;
          }
          return null;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          this.controllers.delete(controller);
        }
      }
      return null;
    };

    const promise = run().finally(() => this.inFlight.delete(index));
    this.inFlight.set(index, promise);
    return promise;
  }

  playUrl(url: string, signal?: AbortSignal, playbackRate?: number, charLen?: number): Promise<boolean> {
    if (signal?.aborted) return Promise.resolve(false);

    this.cancelActive?.();
    this.internalPause = true;
    try {
      for (const el of this.slots) {
        el.pause();
        if (el !== this.standby && el.hasAttribute('src')) {
          el.removeAttribute('src');
        }
      }
    } finally {
      this.internalPause = false;
    }
    this.activeSlot = this.activeSlot === 0 ? 1 : 0;
    const audio = this.active;

    return new Promise<boolean>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
        audio.removeEventListener('pause', onPause);
        signal?.removeEventListener('abort', cancel);
        if (this.cancelActive === cancel) this.cancelActive = null;
      };
      const finish = (played: boolean, error?: Error) => {
        if (settled) return;
        settled = true;
        if (played && charLen && Number.isFinite(audio.duration)) this.recordActualDuration(charLen, audio.duration);
        cleanup();
        if (error) reject(error);
        else resolve(played);
      };
      const cancel = () => {
        finish(false);
        this.internalPause = true;
        try {
          audio.pause();
          audio.removeAttribute('src');
        } finally {
          this.internalPause = false;
        }
      };
      const onEnded = () => finish(true);
      const onError = () => finish(false, new Error('Audio playback failed.'));
      const onPause = () => {
        if (!this.internalPause && !settled && !audio.ended) this.onExternalPause?.();
      };

      this.cancelActive = cancel;
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      audio.addEventListener('pause', onPause);
      signal?.addEventListener('abort', cancel, { once: true });

      if (audio.src !== url || audio.error) {
        audio.src = url;
        audio.load();
      } else if (audio.currentTime > 0) {
        audio.currentTime = 0;
      }
      audio.muted = false;
      audio.volume = 1.0;
      audio.playbackRate = playbackRate ?? this.rate;
      audio.preservesPitch = true;

      if (signal?.aborted) return cancel();
      void audio.play().catch((e: unknown) => finish(false, e instanceof Error ? e : new Error(String(e))));
    });
  }

  pause(): void {
    this.internalPause = true;
    try {
      this.active.pause();
    } finally {
      this.internalPause = false;
    }
  }

  resume(): void {
    if (this.cancelActive && this.active.paused && this.active.src) void this.active.play().catch(() => undefined);
  }

  stop(): void {
    this.cancelActive?.();
    this.internalPause = true;
    try {
      for (const el of this.slots) {
        el.pause();
        el.removeAttribute('src');
      }
    } finally {
      this.internalPause = false;
    }
    this.bumpEpoch();
  }

  abortAllFetches(): void {
    this.generation++;
    this.controllers.forEach((c) => c.abort());
    this.controllers.clear();
    this.inFlight.clear();
  }

  clearCache(): void {
    this.abortAllFetches();
    this.standby.pause();
    this.standby.removeAttribute('src');
    this.lru.forEach(revoke);
    this.lru.clear();
  }
}

export { NeuralTTSPlayer as NeuralTTSProvider, NeuralTTSPlayer as NeuralTtsPlayer };
