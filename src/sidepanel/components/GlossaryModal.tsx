import { useState, type FormEvent } from 'react';
import { TrashIcon } from './Icons';
import { OverlayPanel } from './OverlayPanel';

export interface GlossaryEntry {
  id?: number;
  bookId: string | 'GLOBAL';
  source: string;
  target: string;
  caseSensitive?: boolean;
}

interface GlossaryModalProps {
  currentBookKey?: string;
  currentBookTitle?: string;
  entries: GlossaryEntry[];
  onAddEntry: (entry: Omit<GlossaryEntry, 'id'>) => Promise<void>;
  onAddBatch: (rawText: string, bookId: string) => Promise<number>;
  onDeleteEntry: (id: number) => Promise<void>;
  onClose: () => void;
}

const inputCls = 'w-full text-xs px-2.5 py-1.5 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#171614] text-[#29372f] dark:text-[#D9D3C7] placeholder:text-[#8E877B] focus:outline-none focus:border-[#375b4a] dark:focus:border-[#D49B54]';
const primaryBtn = 'px-3 py-1.5 rounded-lg bg-[#375b4a] hover:bg-[#2d4d3e] dark:bg-[#D49B54] dark:hover:bg-[#c28b45] text-white dark:text-[#171614] text-xs font-semibold shadow-xs transition-colors';

export function GlossaryModal({ currentBookKey, currentBookTitle, entries, onAddEntry, onAddBatch, onDeleteEntry, onClose }: GlossaryModalProps) {
  const [activeTab, setActiveTab] = useState<'single' | 'batch'>('single');
  const [filterScope, setFilterScope] = useState<'all' | 'global' | 'book'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [scope, setScope] = useState<'GLOBAL' | 'BOOK'>('GLOBAL');
  const [batchText, setBatchText] = useState('');
  const [batchScope, setBatchScope] = useState<'GLOBAL' | 'BOOK'>('GLOBAL');
  const [batchResult, setBatchResult] = useState<string | null>(null);

  const targetBookId = currentBookKey || 'CURRENT_BOOK';

  const handleSingleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!source.trim() || !target.trim()) return;
    await onAddEntry({ bookId: scope === 'GLOBAL' ? 'GLOBAL' : targetBookId, source: source.trim(), target: target.trim() });
    setSource('');
    setTarget('');
  };

  const handleBatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!batchText.trim()) return;
    const count = await onAddBatch(batchText, batchScope === 'GLOBAL' ? 'GLOBAL' : targetBookId);
    setBatchResult(`Đã thêm thành công ${count} từ!`);
    setBatchText('');
    setTimeout(() => setBatchResult(null), 3000);
  };

  const filtered = entries.filter((item) => {
    if (filterScope === 'global' && item.bookId !== 'GLOBAL') return false;
    if (filterScope === 'book' && item.bookId === 'GLOBAL') return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return item.source.toLowerCase().includes(q) || item.target.toLowerCase().includes(q);
  });

  const renderScopeRadios = (name: string, val: 'GLOBAL' | 'BOOK', setVal: (v: 'GLOBAL' | 'BOOK') => void) => (
    <div className="flex items-center gap-2.5 text-xs">
      <label className="flex items-center gap-1 cursor-pointer text-[#425247] dark:text-[#D9D3C7]">
        <input type="radio" name={name} checked={val === 'GLOBAL'} onChange={() => setVal('GLOBAL')} className="accent-[#375b4a] dark:accent-[#D49B54]" />
        <span>Toàn cục</span>
      </label>
      {currentBookKey && (
        <label className="flex items-center gap-1 cursor-pointer text-[#425247] dark:text-[#D9D3C7]">
          <input type="radio" name={name} checked={val === 'BOOK'} onChange={() => setVal('BOOK')} className="accent-[#375b4a] dark:accent-[#D49B54]" />
          <span className="truncate max-w-[130px]" title={currentBookTitle || 'Truyện này'}>Truyện này</span>
        </label>
      )}
    </div>
  );

  const scopes: { id: 'all' | 'global' | 'book'; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'global', label: 'Toàn cục' },
    ...(currentBookKey ? [{ id: 'book' as const, label: 'Truyện này' }] : []),
  ];

  return (
    <OverlayPanel variant="modal" title="Từ điển Name & Xưng hô" badge={`${entries.length} từ`} onClose={onClose}>
      <div className="flex border-b border-[#e2e8df] dark:border-[#2E2B26] px-4 pt-2 bg-[#f8faf6] dark:bg-[#1A1815] gap-2">
        {([['single', '+ Thêm từng từ'], ['batch', '📋 Nhập nhanh hàng loạt']] as const).map(([id, label]) => (
          <button key={id} className={`pb-2 text-xs font-semibold border-b-2 transition-all ${activeTab === id ? 'border-[#375b4a] dark:border-[#D49B54] text-[#375b4a] dark:text-[#D49B54]' : 'border-transparent text-[#6e7d73] dark:text-[#8E877B] hover:text-[#252e28] dark:hover:text-[#D9D3C7]'}`} onClick={() => setActiveTab(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="p-4 border-b border-[#e2e8df] dark:border-[#2E2B26] bg-[#fcfdfa] dark:bg-[#1F1D1A]">
        {activeTab === 'single' ? (
          <form onSubmit={handleSingleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#55645b] dark:text-[#8E877B] mb-1">Từ gốc (source)</label>
                <input type="text" required placeholder="VD: Tiêu Viêm" value={source} onChange={(e) => setSource(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#55645b] dark:text-[#8E877B] mb-1">Thay bằng (target)</label>
                <input type="text" required placeholder="VD: Tiêu Viêm" value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              {renderScopeRadios('scope', scope, setScope)}
              <button type="submit" className={primaryBtn}>Thêm từ</button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleBatchSubmit} className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#55645b] dark:text-[#8E877B]">
              <span className="font-bold">Định dạng: từ cũ = từ mới (mỗi dòng 1 cặp)</span>
              {renderScopeRadios('batchScope', batchScope, setBatchScope)}
            </div>
            <textarea rows={3} placeholder={"Tiêu Viêm = Tiêu Viêm\nBạch Tiểu Thuần = Tiểu Thuần\nngươi = bạn"} value={batchText} onChange={(e) => setBatchText(e.target.value)} className={`${inputCls} font-mono p-2`} />
            <div className="flex items-center justify-between">
              {batchResult ? <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 animate-in fade-in">{batchResult}</span> : <span />}
              <button type="submit" className={primaryBtn}>Lưu danh sách</button>
            </div>
          </form>
        )}
      </div>

      <div className="px-4 py-2 border-b border-[#e2e8df] dark:border-[#2E2B26] flex items-center justify-between gap-2 bg-[#fbfcf8] dark:bg-[#171614]">
        <input type="search" placeholder="Tìm từ trong từ điển…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="flex-1 min-w-0 text-xs px-2.5 py-1 rounded-lg border border-[#dce2da] dark:border-[#2E2B26] bg-white dark:bg-[#1F1D1A] text-[#29372f] dark:text-[#D9D3C7] placeholder:text-[#8E877B] focus:outline-none focus:border-[#375b4a] dark:focus:border-[#D49B54]" />
        <div className="flex items-center gap-1 text-[11px] shrink-0">
          {scopes.map((s) => (
            <button key={s.id} className={`px-2 py-0.5 rounded transition-colors ${filterScope === s.id ? 'bg-[#375b4a] dark:bg-[#D49B54] text-white dark:text-[#171614] font-semibold' : 'bg-[#eef3ec] dark:bg-[#2E2B26] text-[#4b5b51] dark:text-[#8E877B] hover:bg-[#e2ebe0] dark:hover:bg-[#38342e]'}`} onClick={() => setFilterScope(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#809087] dark:text-[#8E877B]">
            {entries.length === 0 ? 'Chưa có từ nào trong từ điển. Hãy thêm tên nhân vật hoặc đại từ xưng hô ở trên.' : 'Không tìm thấy từ nào khớp từ khóa.'}
          </div>
        ) : (
          filtered.map((item) => (
            <div key={item.id ?? `${item.bookId}-${item.source}`} className="flex items-center justify-between p-2.5 rounded-xl border border-[#dfe5dc] dark:border-[#2E2B26] bg-white dark:bg-[#171614] hover:border-[#bad2bf] dark:hover:border-[#D49B54]/40 transition-colors shadow-xs">
              <div className="flex items-center gap-2 min-w-0 flex-1 pr-2">
                <span className="font-semibold text-xs text-[#252e28] dark:text-[#D9D3C7] truncate">{item.source}</span>
                <span className="text-xs text-[#7e8e83] dark:text-[#8E877B]">➔</span>
                <span className="font-semibold text-xs text-[#375b4a] dark:text-[#D49B54] truncate">{item.target}</span>
                <span className={`ml-1 text-[10px] font-medium px-1.5 py-0.2 rounded-full shrink-0 border ${item.bookId === 'GLOBAL' ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'}`}>
                  {item.bookId === 'GLOBAL' ? 'Toàn cục' : 'Truyện'}
                </span>
              </div>
              {item.id !== undefined && (
                <button className="p-1 rounded text-slate-400 dark:text-stone-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors" title="Xóa từ" onClick={() => onDeleteEntry(item.id!)}>
                  <TrashIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </OverlayPanel>
  );
}
