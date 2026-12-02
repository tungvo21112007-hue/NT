import { useEffect, useState, type MouseEvent, type FormEvent } from 'react';
import { ArrowRightIcon, PlayIcon, TrashIcon } from './Icons';
import { OverlayPanel } from './OverlayPanel';
import { db, chapterStorage } from '../../core/storage';
import type { TranslatedChapter } from '../../core/types';

interface ChapterQueueDrawerProps {
  currentChapter: TranslatedChapter | null;
  nextChapterUrl: string | null;
  autoNext: boolean;
  onToggleAutoNext: (value: boolean) => void;
  onGoToChapter: (url: string) => void;
  onClose: () => void;
}

const secTitle = 'text-[11px] font-bold uppercase tracking-wider text-[#7a867e] dark:text-[#8E877B] mb-1.5';

export function ChapterQueueDrawer({ currentChapter, nextChapterUrl, autoNext, onToggleAutoNext, onGoToChapter, onClose }: ChapterQueueDrawerProps) {
  const [cachedChapters, setCachedChapters] = useState<TranslatedChapter[]>([]);
  const [manualUrl, setManualUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const loadCachedChapters = async () => {
    setIsLoading(true);
    try {
      const all = await db.chapters.toArray();
      all.sort((a, b) => (b.translatedAt || 0) - (a.translatedAt || 0));
      setCachedChapters(all);
    } catch (err) {
      console.warn('Failed to load cached chapters:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { void loadCachedChapters(); }, [currentChapter?.url]);

  const handleDeleteCached = async (url: string, e: MouseEvent) => {
    e.stopPropagation();
    await chapterStorage.delete(url);
    await loadCachedChapters();
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = manualUrl.trim();
    if (!trimmed) return;
    onGoToChapter(trimmed);
    setManualUrl('');
    onClose();
  };

  const openChapter = (url: string) => { onGoToChapter(url); onClose(); };

  return (
    <OverlayPanel title="Hàng đợi & Danh sách chương" badge={`${cachedChapters.length} đã lưu`} onClose={onClose}>
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#f4f7f2] dark:bg-[#171614] border border-[#dce4db] dark:border-[#2E2B26]">
          <div>
            <p className="text-xs font-semibold text-[#29372f] dark:text-[#D9D3C7]">Tự động chuyển chương</p>
            <p className="text-[10px] text-[#65746b] dark:text-[#8E877B]">Tự cào &amp; đọc chương sau khi kết thúc chương hiện tại</p>
          </div>
          <input type="checkbox" checked={autoNext} onChange={(e) => onToggleAutoNext(e.target.checked)} className="w-4 h-4 rounded text-[#375b4a] dark:text-[#D49B54] accent-[#375b4a] dark:accent-[#D49B54] cursor-pointer" />
        </div>

        <div>
          <h3 className={secTitle}>Chương hiện tại</h3>
          {currentChapter ? (
            <div className="p-3 rounded-xl border border-[#bad2bf] dark:border-[#D49B54]/40 bg-[#e7eee6]/60 dark:bg-[#171614]">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs text-[#203328] dark:text-[#F3ECE0] font-semibold truncate">{currentChapter.title}</strong>
                <span className="text-[10px] bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] px-2 py-0.5 rounded font-medium shrink-0">Đang phát</span>
              </div>
              <p className="text-[10px] text-[#65746b] dark:text-[#8E877B] truncate mt-1">{currentChapter.url}</p>
            </div>
          ) : (
            <p className="text-xs text-[#809087] dark:text-[#8E877B] italic">Chưa có chương nào đang mở.</p>
          )}
        </div>

        <div>
          <h3 className={secTitle}>Chương kế tiếp</h3>
          {nextChapterUrl ? (
            <div className="p-3 rounded-xl border border-[#dce4db] dark:border-[#2E2B26] bg-white dark:bg-[#171614] hover:border-[#bad2bf] dark:hover:border-[#D49B54]/40 transition-colors">
              <p className="text-[11px] text-[#53645a] dark:text-[#8E877B] truncate mb-2">{nextChapterUrl}</p>
              <button className="w-full py-1.5 px-3 rounded-lg bg-[#375b4a] hover:bg-[#2d4d3e] dark:bg-[#D49B54] dark:hover:bg-[#c28b45] text-white dark:text-[#171614] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-xs" onClick={() => openChapter(nextChapterUrl)}>
                <span>Chuyển đến chương này ngay</span><ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="p-3 rounded-xl border border-dashed border-[#dce4db] dark:border-[#2E2B26] text-center">
              <p className="text-xs text-[#809087] dark:text-[#8E877B]">{currentChapter ? 'Không tìm thấy liên kết chương sau trong trang này.' : 'Chưa có thông tin.'}</p>
            </div>
          )}
        </div>

        <div>
          <h3 className={secTitle}>Nhập URL chương bất kỳ</h3>
          <form onSubmit={handleManualSubmit} className="flex gap-1.5">
            <input type="url" placeholder="https://..." value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} className="flex-1 min-w-0 text-xs px-2.5 py-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#171614] text-[#29372f] dark:text-[#D9D3C7] placeholder:text-[#8E877B] focus:outline-none focus:border-[#375b4a] dark:focus:border-[#D49B54]" />
            <button type="submit" disabled={!manualUrl.trim()} className="px-3 py-1.5 rounded-lg bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] text-xs font-semibold hover:bg-[#2d4d3e] dark:hover:bg-[#c28b45] disabled:opacity-40 transition-colors">Mở</button>
          </form>
        </div>

        <div>
          <h3 className={secTitle}>Các chương đã dịch lưu máy ({cachedChapters.length})</h3>
          {isLoading ? (
            <p className="text-xs text-[#809087] dark:text-[#8E877B]">Đang tải danh sách…</p>
          ) : cachedChapters.length === 0 ? (
            <p className="text-xs text-[#809087] dark:text-[#8E877B] italic">Chưa có chương nào trong bộ nhớ đệm.</p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {cachedChapters.map((ch) => {
                const isCurrent = currentChapter?.url === ch.url;
                return (
                  <div key={ch.url} className={`p-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${isCurrent ? 'border-[#bad2bf] dark:border-[#D49B54]/50 bg-[#e7eee6] dark:bg-[#2E2B26]/60' : 'border-[#dfe5dc] dark:border-[#2E2B26] bg-white dark:bg-[#171614] hover:bg-[#f6f9f4] dark:hover:bg-[#2E2B26]/40'}`} onClick={() => !isCurrent && openChapter(ch.url)}>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#252e28] dark:text-[#D9D3C7] truncate">{ch.title || ch.url}</p>
                      <p className="text-[10px] text-[#718078] dark:text-[#8E877B] truncate tabular-nums">
                        {ch.sentences?.length ?? 0} câu{ch.translatedAt ? ` · ${new Date(ch.translatedAt).toLocaleDateString('vi-VN')}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!isCurrent && (
                        <button className="p-1 rounded text-[#426e56] dark:text-[#D49B54] hover:bg-[#e7ece5] dark:hover:bg-[#2E2B26]" title="Đọc chương này" onClick={(e) => { e.stopPropagation(); openChapter(ch.url); }}>
                          <PlayIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button className="p-1 rounded text-[#9b4138] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30" title="Xóa bản dịch này khỏi máy" onClick={(e) => handleDeleteCached(ch.url, e)}>
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </OverlayPanel>
  );
}
