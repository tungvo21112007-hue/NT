import { useEffect, type ReactNode } from 'react';
import { CloseIcon } from './Icons';

interface OverlayPanelProps {
  title: string;
  badge?: string;
  headerActions?: ReactNode;
  variant?: 'drawer' | 'modal';
  onClose: () => void;
  children: ReactNode;
}

export function OverlayPanel({ title, badge, headerActions, variant = 'drawer', onClose, children }: OverlayPanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const header = (
    <div className={`flex items-center justify-between ${variant === 'modal' ? 'px-4 py-3 bg-[#fbfcf8] dark:bg-[#171614]' : 'pb-2 mb-3'} border-b border-[#e2e8df] dark:border-[#2E2B26]`}>
      <div className="flex items-center gap-2 min-w-0">
        <h2 className="text-base font-bold text-[#252e28] dark:text-[#D9D3C7] font-serif truncate">{title}</h2>
        {badge && <span className="text-[11px] font-medium bg-[#e7eee6] dark:bg-[#2E2B26] text-[#375b4a] dark:text-[#D49B54] px-2 py-0.5 rounded-full shrink-0">{badge}</span>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {headerActions}
        <button className="p-1 rounded-lg text-[#65746b] dark:text-[#8E877B] hover:bg-[#e7ece5] dark:hover:bg-[#2E2B26] hover:text-[#252e28] dark:hover:text-[#D9D3C7] transition-colors" onClick={onClose} aria-label="Đóng">
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 dark:bg-black/70 backdrop-blur-xs animate-in fade-in duration-150" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="w-full max-w-md max-h-[88vh] flex flex-col bg-[#fffefa] dark:bg-[#1F1D1A] rounded-2xl border border-[#dfe5dc] dark:border-[#2E2B26] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
          {header}
          {children}
        </div>
      </div>
    );
  }

  return (
    <section className="drawer-panel fixed top-[54px] inset-x-2 bottom-20 z-30 flex flex-col bg-[#fffefa] dark:bg-[#1F1D1A] rounded-2xl border border-[#dfe5dc] dark:border-[#2E2B26] shadow-2xl p-4 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200">
      {header}
      {children}
    </section>
  );
}
