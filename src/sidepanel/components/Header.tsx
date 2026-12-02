import type { ReactNode } from 'react';
import { BookAIcon, BookshelfIcon, MoonIcon, NovelVoiceLogo, QueueIcon, SettingsIcon, StarIcon, SunIcon } from './Icons';

interface HeaderProps {
  localServerOnline: boolean | null; serverLatency?: number | null; checkLocalServer: () => void;
  status: string; hasChapter: boolean; onCrawlAndRead: () => void;
  isBookSaved: boolean; onToggleSaveBook: () => void;
  booksOpen: boolean; onToggleBooks: () => void; queueOpen: boolean; onToggleQueue: () => void;
  glossaryOpen: boolean; onToggleGlossary: () => void; settingsOpen: boolean; onToggleSettings: () => void;
  isDark?: boolean; onToggleTheme?: () => void;
}

const iconBtnBase = 'icon-button w-8 h-8 flex items-center justify-center rounded-lg border border-[#dce2da] dark:border-[#2E2B26] transition-colors';
const iconBtnActive = 'bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] border-[#375b4a] dark:border-[#D49B54]';
const iconBtnIdle = 'text-[#53645a] dark:text-[#8E877B] hover:bg-[#e7ece5] dark:hover:bg-[#2E2B26]';

export function Header({
  localServerOnline, serverLatency, checkLocalServer, status, hasChapter, onCrawlAndRead,
  isBookSaved, onToggleSaveBook, booksOpen, onToggleBooks, queueOpen, onToggleQueue,
  glossaryOpen, onToggleGlossary, settingsOpen, onToggleSettings, isDark = false, onToggleTheme,
}: HeaderProps) {
  const isBusy = status === 'extracting' || status === 'translating';
  const hasLatency = localServerOnline && serverLatency != null;
  const serverTitle = localServerOnline === null
    ? 'Đang kiểm tra Local Server…'
    : localServerOnline
      ? `Local Server (port 8787) sẵn sàng${hasLatency ? ` (${serverLatency}ms)` : ''} — Bấm để kiểm tra lại`
      : 'Local Server chưa bật hoặc mất kết nối — Bấm để kiểm tra lại (./local-translator/start.sh)';

  const navBtns: { active: boolean; label: string; title: string; onClick: () => void; icon: ReactNode }[] = [
    { active: queueOpen, label: 'Hàng đợi chương', title: 'Hàng đợi & Danh sách chương', onClick: onToggleQueue, icon: <QueueIcon className="w-4 h-4" /> },
    { active: booksOpen, label: 'Tủ truyện', title: 'Tủ truyện đã lưu', onClick: onToggleBooks, icon: <BookshelfIcon className="w-4 h-4" /> },
    { active: glossaryOpen, label: 'Từ điển Name & Xưng hô', title: 'Từ điển Name & Xưng hô', onClick: onToggleGlossary, icon: <BookAIcon className="w-4 h-4" /> },
  ];

  return (
    <header className="topbar shrink-0 border-b border-[#dce2da] dark:border-[#2E2B26] px-3 py-2 bg-[#f4f5ef] dark:bg-[#171614]">
      <div className="brand flex items-center gap-2.5 min-w-0">
        <div className="flex-shrink-0 drop-shadow-sm hover:scale-105 transition-transform duration-200">
          <NovelVoiceLogo className="w-[30px] h-[30px]" />
        </div>
        <h1 className="text-[15px] font-serif font-bold text-[#252e28] dark:text-[#EAE5D9] tracking-tight leading-tight truncate min-w-0">NovelVoice</h1>
      </div>

      <div className="header-actions flex items-center gap-1.5 flex-shrink-0">
        <button className="server-status flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#e7ece5] dark:hover:bg-[#1F1D1A] border border-transparent hover:border-[#dfe5dc] dark:hover:border-[#2E2B26] transition-colors" aria-label="Kiểm tra Local Server" title={serverTitle} onClick={checkLocalServer}>
          <span className={`server-status-dot w-2 h-2 rounded-full ring-2 ring-white/80 dark:ring-black/40 ${localServerOnline === null ? 'bg-amber-400 dark:bg-[#D49B54] animate-pulse' : localServerOnline ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-rose-500 dark:bg-rose-600'}`} />
          {hasLatency && <span className="text-[10px] text-[#7a867e] dark:text-[#8E877B] tabular-nums font-mono font-medium">{serverLatency}ms</span>}
        </button>

        <button className={`header-crawl px-3 py-1.5 rounded-lg text-xs font-semibold text-white dark:text-[#171614] shadow-sm transition-all flex items-center gap-1 ${isBusy ? 'bg-slate-400 dark:bg-slate-700 cursor-not-allowed opacity-75' : 'bg-[#375b4a] dark:bg-[#D49B54] hover:bg-[#2d4d3e] dark:hover:bg-[#c28c46] active:scale-95'}`} aria-label="Cào và đọc trang này" title="Cào & Đọc nội dung tab đang mở" disabled={isBusy} onClick={onCrawlAndRead}>
          {isBusy ? <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-white animate-ping" /><span>Đang xử lý…</span></span> : hasChapter ? <span>▶ Đọc lại</span> : <span>Cào &amp; Đọc</span>}
        </button>

        <button className={`${iconBtnBase} ${isBookSaved ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400' : iconBtnIdle}`} aria-label={isBookSaved ? 'Bỏ lưu truyện' : 'Lưu truyện'} title={isBookSaved ? 'Đã lưu trong tủ truyện' : 'Lưu truyện vào tủ'} disabled={!hasChapter} onClick={onToggleSaveBook}>
          <StarIcon filled={isBookSaved} className="w-4 h-4" />
        </button>

        {navBtns.map((b) => (
          <button key={b.label} className={`${iconBtnBase} ${b.active ? iconBtnActive : iconBtnIdle}`} aria-label={b.label} title={b.title} onClick={b.onClick}>
            {b.icon}
          </button>
        ))}

        {onToggleTheme && (
          <button className={`${iconBtnBase} ${isDark ? 'text-amber-400 hover:bg-[#2E2B26]' : 'text-[#53645a] hover:bg-[#e7ece5]'}`} aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang Chế độ Đêm đọc sách'} title={isDark ? 'Chế độ Sáng' : 'Chế độ Đêm đọc sách (Book-Dark)'} onClick={onToggleTheme}>
            {isDark ? <SunIcon className="w-4 h-4" /> : <MoonIcon className="w-4 h-4" />}
          </button>
        )}

        <button className={`${iconBtnBase} ${settingsOpen ? iconBtnActive : iconBtnIdle}`} aria-label="Cài đặt" title="Cài đặt dịch thuật & giọng đọc" onClick={onToggleSettings}>
          <SettingsIcon className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
