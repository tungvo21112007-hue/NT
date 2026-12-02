import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerStatus } from '../hooks/useAudioQueue';
import type { ViewMode, FontSize, FontFamily } from '../hooks/useReaderSettings';
import type { SentenceItem, TranslatedChapter } from '../../core/types';
import { RefreshIcon } from './Icons';

interface SentenceRowProps {
  sentence: SentenceItem; index: number; isActive: boolean; viewMode: ViewMode;
  fontSizeClasses: { original: string; translated: string }; fontClass: string;
  onSeek: (index: number) => void; setRef: (node: HTMLButtonElement | null) => void;
}

const SentenceRow = memo(function SentenceRow({ sentence, index, isActive, viewMode, fontSizeClasses, fontClass, onSeek, setRef }: SentenceRowProps) {
  return (
    <button
      ref={setRef}
      className={`w-full text-left p-2.5 rounded-xl transition-all duration-150 cursor-pointer border ${isActive ? 'bg-[#e7eee6] dark:bg-[rgba(212,155,84,0.14)] border-[#bad2bf] dark:border-[#2E2B26] border-l-4 dark:border-l-2 border-l-[#375b4a] dark:border-l-[#D49B54] shadow-xs' : 'border-transparent hover:bg-[#ebf0e9]/70 dark:hover:bg-[#1F1D1A]'}`}
      onClick={() => onSeek(index)}
    >
      {viewMode !== 'translated' && <p className={`text-[#7a867e] dark:text-[#8E877B] mb-1 ${fontSizeClasses.original} ${fontClass}`}>{sentence.original}</p>}
      {viewMode !== 'original' && (
        <p className={`${isActive ? 'text-[#1b2b22] dark:text-[#F3ECE0] font-medium' : 'text-[#29372f] dark:text-[#D9D3C7]'} ${fontSizeClasses.translated} ${fontClass}`}>
          {sentence.translated?.trim() ? sentence.translated : (
            <span className="inline-flex items-center gap-1.5 italic opacity-75 text-[#809087] dark:text-[#8E877B]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-[#D49B54] animate-pulse inline-block" />
              <span>Đang dịch câu này...</span>
            </span>
          )}
        </p>
      )}
    </button>
  );
});

interface ReadingViewProps {
  status: PlayerStatus; isWaitingForTranslation?: boolean; chapter: TranslatedChapter | null;
  currentIndex: number; isTranslating: boolean; progress: { done: number; total: number };
  error: string; backgroundError: string; bookNavigationError: string; targetLang: string;
  viewMode: ViewMode; fontSize: FontSize; fontFamily: FontFamily;
  onChangeViewMode: (mode: ViewMode) => void; onChangeFontSize: (size: FontSize) => void;
  onChangeFontFamily: (family: FontFamily) => void; onSeek: (index: number) => void;
  onRetranslate: () => void; onCrawlAndRead: () => void; isDrawerOpen: boolean;
}

const statusText: Record<PlayerStatus, string> = {
  idle: 'Sẵn sàng', extracting: 'Đang cào…', translating: 'Đang dịch…', playing: 'Đang đọc', paused: 'Tạm dừng', error: 'Có lỗi',
};
const FONT_SIZES: FontSize[] = ['sm', 'base', 'lg', 'xl'];
const FONT_SIZE_MAP: Record<FontSize, { original: string; translated: string }> = {
  sm: { original: 'text-[11px] leading-[1.6]', translated: 'text-[13px] leading-[1.8]' },
  base: { original: 'text-xs leading-[1.6]', translated: 'text-[14px] leading-[1.8]' },
  lg: { original: 'text-[13px] leading-[1.6]', translated: 'text-[16px] leading-[1.8]' },
  xl: { original: 'text-[14px] leading-[1.6]', translated: 'text-[18px] leading-[1.8]' },
};
const VIEW_MODES: [ViewMode, string, string][] = [
  ['bilingual', 'Song ngữ', 'Hiện cả câu gốc và dịch'],
  ['translated', 'Bản dịch', 'Chỉ hiện tiếng Việt'],
  ['original', 'Nguyên tác', 'Chỉ hiện nguyên tác'],
];
const errBoxCls = 'mb-3 p-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-300 leading-relaxed shadow-xs';

export function ReadingView({
  status, isWaitingForTranslation = false, chapter, currentIndex, isTranslating, progress,
  error, backgroundError, bookNavigationError, targetLang, viewMode, fontSize, fontFamily,
  onChangeViewMode, onChangeFontSize, onChangeFontFamily, onSeek, onRetranslate, onCrawlAndRead, isDrawerOpen,
}: ReadingViewProps) {
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const readerRef = useRef<HTMLElement | null>(null);
  const sentenceRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const isProgrammaticScroll = useRef(false);

  const scrollToCurrentSentence = useCallback(() => {
    const container = readerRef.current;
    const sentence = sentenceRefs.current[currentIndex];
    if (!container || !sentence) return;
    const cr = container.getBoundingClientRect();
    const sr = sentence.getBoundingClientRect();
    const top = container.scrollTop + sr.top - cr.top - (container.clientHeight - sr.height) / 2;
    isProgrammaticScroll.current = true;
    container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    setTimeout(() => { isProgrammaticScroll.current = false; }, 600);
  }, [currentIndex]);

  useEffect(() => {
    if (!autoScrollPaused && !isDrawerOpen) scrollToCurrentSentence();
  }, [autoScrollPaused, isDrawerOpen, currentIndex, scrollToCurrentSentence]);

  const pauseAutoScroll = () => setAutoScrollPaused(true);
  const handleSeek = useCallback((index: number) => { setAutoScrollPaused(false); onSeek(index); }, [onSeek]);
  const fontSizeClasses = FONT_SIZE_MAP[fontSize];
  const fontClass = fontFamily === 'serif' ? 'font-serif' : 'font-sans';
  const stepFont = (delta: -1 | 1) => {
    const next = FONT_SIZES[FONT_SIZES.indexOf(fontSize) + delta];
    if (next) onChangeFontSize(next);
  };

  const dotCls = status === 'playing'
    ? (isWaitingForTranslation ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500 dark:bg-[#D49B54] shadow-[0_0_0_3px_rgba(16,185,129,0.2)]')
    : status === 'translating' || status === 'extracting' ? 'bg-amber-500 animate-pulse' : status === 'error' ? 'bg-rose-500' : 'bg-slate-400 dark:bg-slate-600';

  return (
    <section
      ref={readerRef}
      className="reader-scroll flex-1 overflow-y-auto relative px-3 py-2 scroll-smooth bg-[#f4f5ef] dark:bg-[#171614] text-[#252e28] dark:text-[#D9D3C7]"
      aria-label="Nội dung truyện"
      onWheel={pauseAutoScroll}
      onTouchStart={pauseAutoScroll}
      onTouchMove={pauseAutoScroll}
      onScroll={() => { if (!isProgrammaticScroll.current) setAutoScrollPaused(true); }}
      onPointerDown={(e) => { if (e.clientX >= e.currentTarget.getBoundingClientRect().right - 16) pauseAutoScroll(); }}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 py-1 mb-2 border-b border-[#e2e8df] dark:border-[#2E2B26] text-[11px] text-[#65746b] dark:text-[#8E877B]">
        <div className="flex items-center gap-1.5 font-medium">
          <span className={`w-2 h-2 rounded-full ${dotCls}`} />
          <span className={isWaitingForTranslation && status === 'playing' ? 'text-amber-700 dark:text-amber-400 font-semibold animate-pulse' : ''}>
            {isWaitingForTranslation && status === 'playing' ? 'Đang đợi dịch đoạn tiếp theo…' : statusText[status]}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <div className="flex items-center bg-[#e8ece6] dark:bg-[#1F1D1A] rounded-md p-0.5 text-[10px]">
            {VIEW_MODES.map(([mode, label, title]) => (
              <button key={mode} className={`px-1.5 py-0.5 rounded transition-colors ${viewMode === mode ? 'bg-white dark:bg-[#2E2B26] font-semibold text-[#29372f] dark:text-[#D9D3C7] shadow-xs' : 'text-[#627168] dark:text-[#8E877B] hover:text-[#252e28] dark:hover:text-[#D9D3C7]'}`} onClick={() => onChangeViewMode(mode)} title={title}>
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center border border-[#dce2da] dark:border-[#2E2B26] rounded-md bg-white dark:bg-[#1F1D1A] text-[10px]">
            <button className="px-1.5 py-0.5 hover:bg-[#f0f4ee] dark:hover:bg-[#2E2B26] font-semibold text-[#53645a] dark:text-[#D9D3C7]" onClick={() => stepFont(-1)} title="Thu nhỏ chữ">A-</button>
            <button className="px-1.5 py-0.5 hover:bg-[#f0f4ee] dark:hover:bg-[#2E2B26] font-semibold text-[#53645a] dark:text-[#D9D3C7] border-l border-[#dce2da] dark:border-[#2E2B26]" onClick={() => stepFont(1)} title="Phóng to chữ">A+</button>
          </div>

          <button className="px-1.5 py-0.5 border border-[#dce2da] dark:border-[#2E2B26] rounded-md bg-white dark:bg-[#1F1D1A] text-[10px] font-medium text-[#53645a] dark:text-[#D9D3C7] hover:bg-[#f0f4ee] dark:hover:bg-[#2E2B26]" onClick={() => onChangeFontFamily(fontFamily === 'serif' ? 'sans' : 'serif')} title={fontFamily === 'serif' ? 'Đổi sang font không chân (Sans)' : 'Đổi sang font có chân (Serif)'}>
            {fontFamily === 'serif' ? 'Serif' : 'Sans'}
          </button>

          {chapter && (
            <button className="text-[#426e56] dark:text-[#D49B54] hover:text-[#2d4d3e] dark:hover:text-[#c28c46] p-1 rounded hover:bg-[#e7ece5] dark:hover:bg-[#2E2B26] transition-colors" onClick={onRetranslate} title="Dịch lại chương này">
              <RefreshIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {isTranslating && (
        <div className="mb-3 p-2 bg-[#f0f5ee] rounded-lg border border-[#cce0d2] text-xs">
          <div className="flex justify-between text-[11px] text-[#4b765e] font-semibold mb-1">
            <span>{status === 'playing' ? 'Đang dịch các phần tiếp theo…' : 'Đang dịch gói đầu tiên…'}</span>
            <span>{progress.done}/{progress.total || '…'} gói</span>
          </div>
          <div className="w-full h-1.5 bg-[#dbe6de] rounded-full overflow-hidden">
            <div className="h-full bg-[#375b4a] transition-all duration-300 rounded-full" style={{ width: `${progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 15}%` }} />
          </div>
        </div>
      )}

      {error && <div className={errBoxCls} role="alert">{error}</div>}
      {bookNavigationError && <div className={errBoxCls} role="alert">{bookNavigationError}</div>}
      {backgroundError && (chapter?.sentences.length ?? 0) > 0 && (
        <div className="mb-3 p-2.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-300 leading-relaxed shadow-xs" role="status">
          Dịch phần còn lại bị dừng: {backgroundError} Bạn vẫn có thể nghe tiếp các phần đã dịch xong.
        </div>
      )}

      {chapter ? (
        <div className="chapter-area pb-12">
          <div className="chapter-title pb-3 mb-3 border-b border-[#dfe5dc] dark:border-[#2E2B26]">
            <span className="text-[10px] font-bold tracking-wider uppercase text-[#87948b] dark:text-[#8E877B]">Chương đang đọc</span>
            <h2 className={`text-xl font-bold text-[#29382f] dark:text-[#D9D3C7] mt-1 mb-1 leading-snug ${fontClass}`}>{chapter.title}</h2>
            <p className="text-[11px] text-[#809087] dark:text-[#8E877B] tabular-nums">{chapter.sentences.length} câu · Bản dịch tiếng {targetLang}</p>
          </div>
          <div className="sentence-list space-y-2">
            {chapter.sentences.map((sentence, index) => (
              <SentenceRow key={sentence.id} sentence={sentence} index={index} isActive={currentIndex === index} viewMode={viewMode} fontSizeClasses={fontSizeClasses} fontClass={fontClass} onSeek={handleSeek} setRef={(node) => { sentenceRefs.current[index] = node; }} />
            ))}
          </div>
        </div>
      ) : (
        <div className="empty-state py-12 px-4 text-center flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-[#e4ebe2] dark:bg-[#1F1D1A] text-[#52735d] dark:text-[#D49B54] flex items-center justify-center text-2xl shadow-inner mb-3">📖</div>
          <h2 className="text-base font-bold text-[#29382f] dark:text-[#D9D3C7] mb-1 font-serif">Chưa có chương truyện nào</h2>
          <p className="text-xs text-[#77847b] dark:text-[#8E877B] max-w-[260px] leading-relaxed mb-4">Mở tab trang truyện (Qidian, TruyenFull, Tangthuvien...) rồi bấm nút <strong>Cào &amp; Đọc</strong> ở góc trên.</p>
          <button className="px-4 py-2 rounded-xl bg-[#375b4a] dark:bg-[#D49B54] hover:bg-[#2d4d3e] dark:hover:bg-[#c28c46] text-white dark:text-[#171614] text-xs font-semibold shadow-md shadow-[#294838]/20 transition-all active:scale-95" onClick={onCrawlAndRead}>
            Cào &amp; Đọc trang này ngay
          </button>
        </div>
      )}

      {autoScrollPaused && chapter && (
        <button className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] text-[11px] font-semibold shadow-xl shadow-black/20 hover:bg-[#2d4d3e] dark:hover:bg-[#c28c46] transition-all flex items-center gap-1.5 active:scale-95 border border-white/20 dark:border-black/20 animate-bounce" onClick={() => { setAutoScrollPaused(false); scrollToCurrentSentence(); }} title="Cuộn mượt về câu đang đọc và tiếp tục tự cuộn">
          <span>↓ Về câu đang đọc</span>
        </button>
      )}
    </section>
  );
}
