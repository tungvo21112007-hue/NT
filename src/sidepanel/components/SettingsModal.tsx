import { useState, type ReactNode } from 'react';
import type { AppSettings } from '../../core/types';
import { RefreshIcon } from './Icons';
import { OverlayPanel } from './OverlayPanel';

export interface ApiPreset { id: string; name: string; provider: AppSettings['provider']; baseUrl: string; model: string; }

interface SettingsModalProps {
  settings: AppSettings; activePreset: string | null; presets: ApiPreset[]; settingsReady: boolean;
  localServerOnline: boolean | null; serverError?: string; autoNext: boolean; skipAuthorNote: boolean;
  onSelectPreset: (preset: ApiPreset) => void; onChangeProvider: (provider: AppSettings['provider']) => void;
  onSaveApiKey: (key: string) => void; onSaveSettings: (settings: AppSettings) => void;
  onApplyLanServer?: (raw: string) => Promise<boolean>; onTestVoice?: () => Promise<string | null>;
  onToggleAutoNext: (value: boolean) => void; onToggleSkipAuthorNote: (value: boolean) => void;
  onCheckLocalServer: () => void;
  onClearAudioCache?: () => Promise<{ cleared_ram_bytes: number; cleared_disk_bytes: number } | null>;
  onClose: () => void;
}

const fieldCls = 'w-full text-xs px-2.5 py-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#171614] text-[#29372f] dark:text-[#D9D3C7] placeholder:text-[#8E877B] focus:outline-none focus:border-[#375b4a] dark:focus:border-[#D49B54]';
const labelCls = 'text-xs font-semibold text-[#53645a] dark:text-[#8E877B] block';
const cardCls = 'flex items-center justify-between p-2.5 rounded-xl bg-[#f4f7f2] dark:bg-[#171614] border border-[#dce4db] dark:border-[#2E2B26]';
const checkCls = 'w-4 h-4 rounded text-[#375b4a] dark:text-[#D49B54] accent-[#375b4a] dark:accent-[#D49B54] cursor-pointer shrink-0';

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1"><label className={labelCls}>{label}</label>{children}</div>
);

export function SettingsModal({
  settings, activePreset, presets, settingsReady, localServerOnline, serverError, autoNext, skipAuthorNote,
  onSelectPreset, onChangeProvider, onSaveApiKey, onSaveSettings, onApplyLanServer, onTestVoice, onToggleAutoNext, onToggleSkipAuthorNote, onCheckLocalServer, onClearAudioCache, onClose,
}: SettingsModalProps) {
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheClearMsg, setCacheClearMsg] = useState<string | null>(null);
  const [lanInput, setLanInput] = useState(() => (settings.ttsBaseUrl || settings.baseUrl || '').replace(/\/v1\/?$/iu, ''));
  const [lanMsg, setLanMsg] = useState<string | null>(null);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);

  const handleApplyLan = async () => {
    if (!onApplyLanServer) return;
    const ok = await onApplyLanServer(lanInput);
    setLanMsg(ok ? 'Đã đồng bộ cho Dịch & Giọng đọc.' : 'Địa chỉ không hợp lệ (VD: 192.168.1.16).');
    if (ok) setTimeout(onCheckLocalServer, 100);
  };

  const handleTestVoice = async () => {
    if (!onTestVoice || testingVoice) return;
    setTestingVoice(true);
    setVoiceMsg(null);
    const err = await onTestVoice();
    setVoiceMsg(err ?? 'Đã phát thử giọng Ngọc Huyền.');
    setTestingVoice(false);
  };

  const handleClearCache = async () => {
    if (!onClearAudioCache || clearingCache) return;
    setClearingCache(true);
    setCacheClearMsg(null);
    try {
      const res = await onClearAudioCache();
      setCacheClearMsg(res ? `Đã giải phóng ${(res.cleared_ram_bytes / 1048576).toFixed(1)} MB RAM & ${(res.cleared_disk_bytes / 1048576).toFixed(1)} MB Disk` : 'Đã xóa bộ nhớ đệm audio.');
    } catch {
      setCacheClearMsg('Lỗi khi xóa bộ nhớ đệm.');
    } finally {
      setClearingCache(false);
      setTimeout(() => setCacheClearMsg(null), 4000);
    }
  };

  const serverCardTone = localServerOnline === null ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60'
    : localServerOnline ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
      : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60';

  return (
    <OverlayPanel title="Cài đặt ứng dụng" badge={settingsReady ? '✓ Đã đồng bộ' : 'Đang tải…'} onClose={onClose}>
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${serverCardTone}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${localServerOnline === null ? 'bg-amber-400 animate-pulse' : localServerOnline ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-rose-500'}`} />
              <span className="text-xs font-bold text-[#252e28] dark:text-[#D9D3C7]">
                {localServerOnline === null ? 'Đang kiểm tra Local Server…' : localServerOnline ? 'Local Translator (port 8787) đang online' : 'Local Translator chưa bật hoặc lỗi kết nối'}
              </span>
            </div>
            <p className="text-[10px] text-[#65746b] dark:text-[#8E877B] mt-0.5">
              {localServerOnline ? 'Dịch thuật Hachimi & giọng đọc cục bộ sẵn sàng.' : (serverError || 'Chạy `./local-translator/start.sh` trên Mac để bật máy chủ.')}
            </p>
          </div>
          <button className="p-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#1F1D1A] text-[#53645a] dark:text-[#D9D3C7] hover:bg-[#f0f4ee] dark:hover:bg-[#2E2B26] transition-colors shrink-0" onClick={onCheckLocalServer} title="Kiểm tra lại">
            <RefreshIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        {onApplyLanServer && (
          <div className="p-2.5 rounded-xl bg-[#f4f7f2] dark:bg-[#171614] border border-[#dce4db] dark:border-[#2E2B26] space-y-1.5">
            <label className={labelCls}>Kết nối nhanh Server Mac (LAN cho iPhone)</label>
            <div className="flex gap-1.5">
              <input type="text" value={lanInput} onChange={(e) => setLanInput(e.target.value)} placeholder="192.168.1.16 hoặc http://192.168.1.16:8787" className={fieldCls} />
              <button type="button" onClick={() => void handleApplyLan()} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] shrink-0 active:scale-95">
                Áp dụng
              </button>
            </div>
            {lanMsg && <p className="text-[10px] text-[#375b4a] dark:text-[#D49B54]">{lanMsg}</p>}
          </div>
        )}

        <div>
          <label className="text-[11px] font-bold uppercase tracking-wider text-[#7a867e] dark:text-[#8E877B] block mb-1.5">Mẫu cấu hình nhanh</label>
          <div className="grid grid-cols-2 gap-1.5">
            {presets.map((p) => {
              const sel = activePreset === p.id;
              return (
                <button key={p.id} className={`p-2 rounded-xl border text-xs font-semibold text-left transition-all ${sel ? 'bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] border-[#375b4a] dark:border-[#D49B54] shadow-xs' : 'bg-white dark:bg-[#171614] text-[#29372f] dark:text-[#D9D3C7] border-[#dfe5dc] dark:border-[#2E2B26] hover:bg-[#f4f7f2] dark:hover:bg-[#2E2B26]/40'}`} onClick={() => onSelectPreset(p)}>
                  <p className="font-bold truncate">{p.name}</p>
                  <p className={`text-[10px] truncate ${sel ? 'text-[#e2ece5] dark:text-[#382b1c]' : 'text-[#7a867e] dark:text-[#8E877B]'}`}>{p.model || p.provider}</p>
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Nhà cung cấp AI dịch thuật">
          <select value={settings.provider} onChange={(e) => onChangeProvider(e.target.value as AppSettings['provider'])} className={`${fieldCls} py-2`}>
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI-compatible (DeepSeek, Groq, OpenRouter, vLLM, Local QT)</option>
            <option value="ollama">Ollama</option>
          </select>
        </Field>

        {settings.provider !== 'ollama' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className={labelCls}>API Key</label>
              <span className="text-[10px] text-[#7a867e] dark:text-[#8E877B]">Mỗi dòng 1 key để xoay vòng khi 429</span>
            </div>
            <textarea rows={3} value={settings.apiKey} onChange={(e) => onSaveApiKey(e.target.value)} placeholder="Nhập API key…" spellCheck={false} autoComplete="off" className={`${fieldCls} p-2 font-mono`} />
          </div>
        )}

        <Field label="Base URL tùy chỉnh (tùy chọn)">
          <input type="text" value={settings.baseUrl ?? ''} onChange={(e) => onSaveSettings({ ...settings, baseUrl: e.target.value || undefined })} placeholder={settings.provider === 'ollama' ? 'http://localhost:11434' : 'Để trống để dùng mặc định'} className={fieldCls} />
        </Field>
        <Field label="Tên mô hình (Model)">
          <input type="text" value={settings.model} onChange={(e) => onSaveSettings({ ...settings, model: e.target.value })} placeholder="Ví dụ: gemini-3.8-flash, deepseek-chat..." className={fieldCls} />
        </Field>
        <Field label="Ngôn ngữ đích">
          <input type="text" value={settings.targetLang} onChange={(e) => onSaveSettings({ ...settings, targetLang: e.target.value })} placeholder="vi" className={fieldCls} />
        </Field>
        <Field label="Giọng đọc (TTS)">
          <div className="w-full text-xs px-2.5 py-2 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-[#f4f7f2] dark:bg-[#171614] text-[#29372f] dark:text-[#D9D3C7] flex items-center justify-between gap-2">
            <span className="font-medium truncate">Piper Ngọc Huyền (Offline mượt — Nữ đọc truyện)</span>
            {onTestVoice ? (
              <button type="button" onClick={() => void handleTestVoice()} disabled={testingVoice} className="text-[10px] font-semibold text-[#375b4a] dark:text-[#D49B54] bg-[#e7eee6] dark:bg-[#2E2B26] px-2 py-0.5 rounded shrink-0 hover:opacity-80 disabled:opacity-50">
                {testingVoice ? 'Đang thử…' : 'Nghe thử'}
              </button>
            ) : (
              <span className="text-[10px] font-semibold text-[#375b4a] dark:text-[#D49B54] bg-[#e7eee6] dark:bg-[#2E2B26] px-1.5 py-0.5 rounded shrink-0">Mặc định</span>
            )}
          </div>
          {voiceMsg && <p className="text-[10px] text-[#53645a] dark:text-[#D49B54]">{voiceMsg}</p>}
        </Field>

        <Field label="Cloud TTS URL (tùy chọn)">
          <input type="text" value={settings.ttsBaseUrl ?? ''} onChange={(e) => onSaveSettings({ ...settings, ttsBaseUrl: e.target.value.trim() || undefined })} placeholder="https://novelvoice-tts.xxx.workers.dev — để trống sẽ dùng Local 8787" className={fieldCls} />
        </Field>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-[#53645a] dark:text-[#8E877B]">
            <span>Tốc độ đọc mặc định</span>
            <span className="text-[#375b4a] dark:text-[#D49B54] font-bold tabular-nums">{settings.speechRate.toFixed(2)}×</span>
          </div>
          <input type="range" min="0.75" max="2" step="0.05" value={settings.speechRate} onChange={(e) => onSaveSettings({ ...settings, speechRate: Number(e.target.value) })} className="w-full h-1.5 bg-[#e2e8df] dark:bg-[#2E2B26] rounded-lg appearance-none cursor-pointer accent-[#375b4a] dark:accent-[#D49B54]" />
        </div>

        <div className={cardCls}>
          <span className="text-xs font-semibold text-[#29372f] dark:text-[#D9D3C7]">Tự động chuyển chương sau khi đọc hết</span>
          <input type="checkbox" checked={autoNext} onChange={(e) => onToggleAutoNext(e.target.checked)} className={checkCls} />
        </div>

        <div className={cardCls}>
          <div className="min-w-0 pr-2">
            <span className="text-xs font-semibold text-[#29372f] dark:text-[#D9D3C7] block">Bỏ qua lời tác giả cuối chương (PS)</span>
            <span className="text-[10px] text-[#65746b] dark:text-[#8E877B] block mt-0.5">Lọc bỏ các đoạn P.S, tác giả nói, cầu phiếu ở cuối chương</span>
          </div>
          <input type="checkbox" checked={skipAuthorNote} onChange={(e) => onToggleSkipAuthorNote(e.target.checked)} className={checkCls} />
        </div>

        {onClearAudioCache && (
          <div className="p-2.5 rounded-xl bg-[#f4f7f2] dark:bg-[#171614] border border-[#dce4db] dark:border-[#2E2B26] space-y-2">
            <div className="flex items-center justify-between">
              <div className="min-w-0 pr-2">
                <span className="text-xs font-semibold text-[#29372f] dark:text-[#D9D3C7] block">Bộ nhớ đệm giọng đọc</span>
                <span className="text-[10px] text-[#65746b] dark:text-[#8E877B] block mt-0.5">Xóa toàn bộ audio đã cache trong RAM &amp; Disk của server</span>
              </div>
              <button type="button" onClick={handleClearCache} disabled={clearingCache} className="px-2.5 py-1 text-xs font-medium rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#1F1D1A] text-[#29372f] dark:text-[#D9D3C7] hover:bg-[#eaece8] dark:hover:bg-[#2A2723] hover:border-[#375b4a] dark:hover:border-[#D49B54] transition-colors disabled:opacity-50 shrink-0">
                {clearingCache ? 'Đang xóa…' : 'Xóa bộ nhớ đệm'}
              </button>
            </div>
            {cacheClearMsg && <p className="text-[11px] font-medium text-[#375b4a] dark:text-[#D49B54] bg-[#eef3eb] dark:bg-[#2A2723] px-2 py-1 rounded-md transition-all">{cacheClearMsg}</p>}
          </div>
        )}
      </div>
    </OverlayPanel>
  );
}
