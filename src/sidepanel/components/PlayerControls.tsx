import { useState } from 'react';
import { ArrowRightIcon, MoonIcon, PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, StopIcon } from './Icons';
import type { PlayerStatus } from '../hooks/useAudioQueue';
import type { SleepTimerOption } from '../hooks/useSleepTimer';

interface PlayerControlsProps {
  status: PlayerStatus; currentIndex: number; totalSentences: number; speechRate: number;
  autoNext: boolean; nextChapterUrl: string | null;
  sleepTimerOption?: SleepTimerOption; sleepTimerFormatted?: string | null;
  onSelectSleepTimer?: (option: SleepTimerOption) => void;
  onPlay: () => void; onPause: () => void; onStop: () => void; onSeek: (index: number) => void;
  onChangeRate: (rate: number) => void; onToggleAutoNext: (value: boolean) => void;
  onGoToNextChapter: (url: string) => void;
}

const SPEED_PRESETS = [0.75, 1.0, 1.25, 1.5, 2.0];
const SLEEP_OPTIONS: { id: SleepTimerOption; label: string }[] = [
  { id: 'off', label: 'Tắt' }, { id: 15, label: '15 phút' }, { id: 30, label: '30 phút' },
  { id: 45, label: '45 phút' }, { id: 60, label: '60 phút' }, { id: 'end_of_chapter', label: 'Hết chương này' },
];
const ctrlBtn = 'control-button w-9 h-9 rounded-lg flex items-center justify-center text-[#53645a] dark:text-[#8E877B] hover:bg-[#e9eee7] dark:hover:bg-[#2E2B26] disabled:opacity-35 disabled:cursor-not-allowed transition-colors';
const sliderCls = 'w-full h-1.5 bg-[#e2e8df] dark:bg-[#2E2B26] rounded-lg appearance-none cursor-pointer accent-[#375b4a] dark:accent-[#D49B54]';

export function PlayerControls({
  status, currentIndex, totalSentences, speechRate, autoNext, nextChapterUrl,
  sleepTimerOption = 'off', sleepTimerFormatted = null, onSelectSleepTimer,
  onPlay, onPause, onStop, onSeek, onChangeRate, onToggleAutoNext, onGoToNextChapter,
}: PlayerControlsProps) {
  const [openMenu, setOpenMenu] = useState<'speed' | 'sleep' | null>(null);
  const isPlaying = status === 'playing';
  const hasContent = totalSentences > 0;
  const progressPercent = hasContent ? Math.round(((currentIndex + 1) / totalSentences) * 100) : 0;

  return (
    <footer className="player-bar shrink-0 border-t border-[#dce2da] dark:border-[#2E2B26] bg-[#fbfcf8]/95 dark:bg-[#1F1D1A]/95 backdrop-blur-md px-3 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] shadow-lg space-y-2">
      {hasContent && (
        <div className="flex flex-col gap-1 px-1">
          <div className="flex items-center justify-between text-[11px] text-[#65746b] dark:text-[#8E877B] tabular-nums">
            <span className="font-medium">Câu <strong className="text-[#252e28] dark:text-[#D9D3C7]">{currentIndex + 1}</strong> / {totalSentences}</span>
            <span className="text-[10px] font-semibold text-[#4b765e] dark:text-[#D49B54] bg-[#e7eee6] dark:bg-[#2E2B26] px-1.5 py-0.5 rounded">{progressPercent}%</span>
          </div>
          <input type="range" min={0} max={Math.max(0, totalSentences - 1)} value={currentIndex} onChange={(e) => onSeek(Number(e.target.value))} className={sliderCls} aria-label="Tua nhanh câu đọc" />
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5">
        <button className={ctrlBtn} aria-label="Câu trước" title="Câu trước" disabled={!hasContent || currentIndex === 0} onClick={() => onSeek(currentIndex - 1)}><SkipBackIcon className="w-4 h-4" /></button>

        <button className="play-button w-11 h-11 rounded-xl bg-[#375b4a] dark:bg-[#D49B54] hover:bg-[#2d4d3e] dark:hover:bg-[#c28c46] text-white dark:text-[#171614] flex items-center justify-center shadow-md shadow-[#294838]/20 disabled:opacity-40 disabled:cursor-not-allowed transition-transform active:scale-95" aria-label={isPlaying ? 'Tạm dừng' : 'Phát'} title={isPlaying ? 'Tạm dừng (Space)' : 'Phát tiếp (Space)'} disabled={!hasContent} onClick={() => (isPlaying ? onPause() : onPlay())}>
          {isPlaying ? <PauseIcon className="w-5 h-5" /> : <PlayIcon className="w-5 h-5 ml-0.5" />}
        </button>

        <button className={ctrlBtn} aria-label="Dừng hẳn" title="Dừng hẳn" disabled={!hasContent} onClick={onStop}><StopIcon className="w-4 h-4" /></button>
        <button className={ctrlBtn} aria-label="Câu sau" title="Câu sau" disabled={!hasContent || currentIndex >= totalSentences - 1} onClick={() => onSeek(currentIndex + 1)}><SkipForwardIcon className="w-4 h-4" /></button>

        <div className="relative">
          <button className="px-2 py-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#1F1D1A] text-[11px] font-semibold text-[#426e56] dark:text-[#D49B54] hover:bg-[#f4f7f2] dark:hover:bg-[#2E2B26] transition-colors" title="Tốc độ đọc" onClick={() => setOpenMenu(openMenu === 'speed' ? null : 'speed')}>
            {speechRate.toFixed(2)}×
          </button>
          {openMenu === 'speed' && (
            <div className="absolute bottom-11 right-0 z-30 p-2 bg-white dark:bg-[#1F1D1A] rounded-xl shadow-xl border border-[#dce2da] dark:border-[#2E2B26] min-w-[150px] space-y-2 animate-in fade-in" onMouseLeave={() => setOpenMenu(null)}>
              <div className="flex items-center justify-between text-[11px] font-bold text-[#53645a] dark:text-[#8E877B] px-1">
                <span>Tốc độ đọc</span><span className="text-[#375b4a] dark:text-[#D49B54]">{speechRate.toFixed(2)}×</span>
              </div>
              <input type="range" min="0.75" max="2" step="0.05" value={speechRate} onChange={(e) => onChangeRate(Number(e.target.value))} className={sliderCls} />
              <div className="flex justify-between gap-1">
                {SPEED_PRESETS.map((p) => (
                  <button key={p} className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${speechRate === p ? 'bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614]' : 'bg-[#f0f4ee] dark:bg-[#2E2B26] text-[#53645a] dark:text-[#D9D3C7] hover:bg-[#e2ebe0] dark:hover:bg-[#3D3933]'}`} onClick={() => { onChangeRate(p); setOpenMenu(null); }}>
                    {p}×
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors ${sleepTimerOption !== 'off' ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 shadow-xs' : 'border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#1F1D1A] text-[#53645a] dark:text-[#8E877B] hover:bg-[#f4f7f2] dark:hover:bg-[#2E2B26]'}`} title="Hẹn giờ tắt (Sleep Timer)" onClick={() => setOpenMenu(openMenu === 'sleep' ? null : 'sleep')}>
            <MoonIcon className="w-3.5 h-3.5" />
            {sleepTimerFormatted && <span className="font-mono text-[10px] tabular-nums">{sleepTimerFormatted}</span>}
          </button>
          {openMenu === 'sleep' && (
            <div className="absolute bottom-11 right-0 z-30 p-2 bg-white dark:bg-[#1F1D1A] rounded-xl shadow-xl border border-[#dce2da] dark:border-[#2E2B26] min-w-[135px] space-y-1 animate-in fade-in" onMouseLeave={() => setOpenMenu(null)}>
              <div className="text-[10px] font-bold text-[#7a867e] dark:text-[#8E877B] uppercase px-1 pb-1 border-b border-[#f0f4ee] dark:border-[#2E2B26]">Hẹn giờ tắt</div>
              {SLEEP_OPTIONS.map((item) => (
                <button key={String(item.id)} className={`w-full text-left px-2 py-1 rounded text-xs font-medium transition-colors ${sleepTimerOption === item.id ? 'bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614]' : 'text-[#29372f] dark:text-[#D9D3C7] hover:bg-[#f0f4ee] dark:hover:bg-[#2E2B26]'}`} onClick={() => { onSelectSleepTimer?.(item.id); setOpenMenu(null); }}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="flex items-center gap-1.5 text-[10px] text-[#65746b] dark:text-[#8E877B] cursor-pointer select-none bg-[#f2f5ef] dark:bg-[#1F1D1A] px-2 py-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] hover:bg-[#e7ece5] dark:hover:bg-[#2E2B26] transition-colors" title="Tự động cào và phát chương tiếp theo khi đọc hết chương này">
          <input type="checkbox" checked={autoNext} onChange={(e) => onToggleAutoNext(e.target.checked)} className="w-3.5 h-3.5 rounded text-[#375b4a] dark:text-[#D49B54] accent-[#375b4a] dark:accent-[#D49B54] cursor-pointer" />
          <span className="font-semibold text-[#426e56] dark:text-[#D49B54]">Tự chuyển</span>
        </label>
      </div>

      {nextChapterUrl && (
        <button className="w-full py-1.5 px-3 rounded-lg border border-[#c4d4c8] dark:border-[#2E2B26] bg-[#edf3eb] dark:bg-[#262420] hover:bg-[#e1ece0] dark:hover:bg-[#2E2B26] text-[#325843] dark:text-[#D49B54] text-xs font-semibold flex items-center justify-between transition-colors shadow-sm" onClick={() => onGoToNextChapter(nextChapterUrl)}>
          <span>Sang chương tiếp theo</span><ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
      )}
    </footer>
  );
}
