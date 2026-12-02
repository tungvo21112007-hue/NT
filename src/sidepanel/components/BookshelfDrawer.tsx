import { useRef, useState, type FormEvent, type ChangeEvent } from 'react';
import type { SavedBook } from '../../core/types';
import { exportLibraryBackup, importLibraryBackup } from '../../core/backup';
import { DownloadIcon, EditIcon, StarIcon, TrashIcon, UploadIcon } from './Icons';
import { OverlayPanel } from './OverlayPanel';

interface BookshelfDrawerProps {
  books: SavedBook[];
  onContinueBook: (book: SavedBook) => void;
  onRemoveBook: (book: SavedBook) => void;
  onRenameBook: (book: SavedBook, newTitle: string) => void;
  onTogglePinned: (book: SavedBook) => void;
  onCleanDuplicates: () => void;
  onRefreshBooks: () => Promise<void>;
  onClose: () => void;
}

const relativeTime = (ts: number) => {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
};

const hdrBtn = 'text-[11px] text-[#375b4a] dark:text-[#D49B54] font-semibold px-2 py-1 rounded bg-[#eef3ec] hover:bg-[#e2ebe0] dark:bg-[#2E2B26] dark:hover:bg-[#38342e] flex items-center gap-1 transition-colors';

export function BookshelfDrawer({ books, onContinueBook, onRemoveBook, onRenameBook, onTogglePinned, onCleanDuplicates, onRefreshBooks, onClose }: BookshelfDrawerProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flash = (ok: boolean, text: string, ms = 3500) => {
    setNotice({ ok, text });
    if (ok) setTimeout(() => setNotice(null), ms);
  };

  const handleExport = async () => {
    try {
      const blob = new Blob([JSON.stringify(await exportLibraryBackup(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: `novelvoice-backup-${new Date().toISOString().slice(0, 10)}.json` });
      a.click();
      URL.revokeObjectURL(url);
      flash(true, 'Đã tải xuống tập tin sao lưu.', 3000);
    } catch (err) {
      flash(false, (err as Error).message || 'Lỗi khi xuất sao lưu.');
    }
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await importLibraryBackup(JSON.parse(await file.text()));
      await onRefreshBooks();
      flash(true, `Đã khôi phục thành công ${res.booksRestored} bộ truyện!`, 4000);
    } catch (err) {
      flash(false, (err as Error).message || 'Tập tin sao lưu không hợp lệ.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const q = searchQuery.toLowerCase();
  const filtered = books.filter((b) => (b.title || '').toLowerCase().includes(q) || (b.lastChapterTitle || '').toLowerCase().includes(q));
  const groups = [
    { label: 'Đã ghim', list: filtered.filter((b) => b.isSaved) },
    { label: 'Đọc gần đây', list: filtered.filter((b) => !b.isSaved) },
  ];

  const saveRename = (book: SavedBook, e: FormEvent) => {
    e.preventDefault();
    if (draftTitle.trim()) onRenameBook(book, draftTitle.trim());
    setEditingKey(null);
  };

  const renderBook = (book: SavedBook) => (
    <article key={book.bookKey} className="p-3 rounded-xl border border-[#dfe5dc] dark:border-[#2E2B26] bg-white dark:bg-[#171614] hover:border-[#bad2bf] dark:hover:border-[#D49B54]/40 transition-all shadow-xs space-y-2">
      <div className="flex items-center gap-2">
        {editingKey === book.bookKey ? (
          <form onSubmit={(e) => saveRename(book, e)} className="flex flex-1 gap-1 min-w-0">
            <input autoFocus className="flex-1 min-w-0 text-xs px-2 py-1 rounded border border-[#bad2bf] dark:border-[#2E2B26] bg-white dark:bg-[#1F1D1A] text-[#252e28] dark:text-[#D9D3C7] focus:outline-none" value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
            <button type="submit" className="text-xs px-2 py-1 rounded bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] font-medium">Lưu</button>
            <button type="button" className="text-xs px-2 py-1 rounded bg-slate-200 dark:bg-[#2E2B26] text-slate-700 dark:text-[#D9D3C7]" onClick={() => setEditingKey(null)}>Hủy</button>
          </form>
        ) : (
          <>
            <strong className="text-xs font-bold text-[#252e28] dark:text-[#D9D3C7] truncate flex-1 min-w-0">{book.title}</strong>
            <button className="p-1 rounded text-[#7a867e] dark:text-[#8E877B] hover:text-[#252e28] dark:hover:text-[#D9D3C7] hover:bg-[#f0f4ee] dark:hover:bg-[#2E2B26] transition-colors" title="Đổi tên truyện" onClick={() => { setEditingKey(book.bookKey); setDraftTitle(book.title); }}>
              <EditIcon className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <button className={`p-1 rounded transition-colors ${book.isSaved ? 'text-amber-500 hover:text-amber-600' : 'text-slate-400 hover:text-slate-600 dark:text-stone-500'}`} title={book.isSaved ? 'Bỏ ghim' : 'Ghim vào danh sách'} onClick={() => onTogglePinned(book)}>
          <StarIcon filled={book.isSaved} className="w-4 h-4" />
        </button>
      </div>
      <div className="text-[11px] text-[#65746b] dark:text-[#8E877B]">
        <p className="truncate font-medium text-[#46574d] dark:text-[#D9D3C7]">{book.lastChapterTitle}</p>
        <p className="text-[10px] text-[#829087] dark:text-[#8E877B] mt-0.5 tabular-nums">Đến câu {book.lastSentenceIndex + 1} · {relativeTime(book.updatedAt)}</p>
      </div>
      <div className="flex items-center justify-between pt-1 border-t border-[#f0f4ee] dark:border-[#2E2B26]">
        <button className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400 p-1 flex items-center gap-1 transition-colors" onClick={() => onRemoveBook(book)}>
          <TrashIcon className="w-3.5 h-3.5" /><span>Xóa</span>
        </button>
        <button className="px-3 py-1 rounded-lg bg-[#375b4a] hover:bg-[#2d4d3e] dark:bg-[#D49B54] dark:hover:bg-[#c28b45] text-white dark:text-[#171614] text-xs font-semibold shadow-xs transition-colors" onClick={() => onContinueBook(book)}>
          Đọc tiếp
        </button>
      </div>
    </article>
  );

  return (
    <OverlayPanel
      title="Tủ truyện"
      badge={`${books.length} bộ`}
      onClose={onClose}
      headerActions={
        <>
          <button className={hdrBtn} onClick={handleExport} title="Xuất sao lưu toàn bộ tủ truyện ra tập tin JSON"><DownloadIcon className="w-3 h-3" /><span>Xuất</span></button>
          <button className={hdrBtn} onClick={() => fileInputRef.current?.click()} title="Khôi phục tủ truyện từ tập tin JSON"><UploadIcon className="w-3 h-3" /><span>Khôi phục</span></button>
          <input type="file" ref={fileInputRef} accept=".json,application/json" onChange={handleImport} className="hidden" />
          {books.length > 1 && <button className="text-[11px] text-[#426e56] dark:text-[#D49B54] font-semibold px-2 py-1 rounded hover:bg-[#e7ece5] dark:hover:bg-[#2E2B26] transition-colors" onClick={onCleanDuplicates} title="Dọn trùng lặp truyện">Dọn trùng</button>}
        </>
      }
    >
      {notice && (
        <div className={`mb-2 p-2 rounded-lg border text-xs font-medium ${notice.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'}`}>
          {notice.text}
        </div>
      )}
      {books.length > 3 && (
        <input type="search" placeholder="Tìm truyện trong tủ…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="mb-3 w-full text-xs px-2.5 py-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#171614] text-[#29372f] dark:text-[#D9D3C7] placeholder:text-[#8E877B] focus:outline-none focus:border-[#375b4a] dark:focus:border-[#D49B54]" />
      )}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {books.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#809087] dark:text-[#8E877B] leading-relaxed">
            Chưa có truyện nào trong tủ.<br />Bấm biểu tượng ngôi sao <strong>★</strong> khi đang đọc để ghim truyện vào tủ.
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#809087] dark:text-[#8E877B]">Không tìm thấy truyện nào khớp từ khóa.</p>
        ) : (
          groups.map((g) => g.list.length > 0 && (
            <div key={g.label}>
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#7a867e] dark:text-[#8E877B] mb-2 flex items-center gap-1">
                <span>{g.label}</span><span className="text-[#375b4a] dark:text-[#D49B54]">({g.list.length})</span>
              </h3>
              <div className="space-y-2">{g.list.map(renderBook)}</div>
            </div>
          ))
        )}
      </div>
    </OverlayPanel>
  );
}
