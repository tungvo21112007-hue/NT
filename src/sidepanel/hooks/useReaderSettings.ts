import { useEffect, useState } from 'react';

export type ViewMode = 'bilingual' | 'translated' | 'original';
export type FontSize = 'sm' | 'base' | 'lg' | 'xl';
export type FontFamily = 'serif' | 'sans';

const K = { view: 'novelvoice_view_mode', size: 'novelvoice_font_size', font: 'novelvoice_font_family' } as const;

export function useReaderSettings() {
  const [viewMode, setViewModeState] = useState<ViewMode>('bilingual');
  const [fontSize, setFontSizeState] = useState<FontSize>('base');
  const [fontFamily, setFontFamilyState] = useState<FontFamily>('serif');

  useEffect(() => {
    void chrome.storage.local.get([K.view, K.size, K.font]).then((r) => {
      if (r[K.view]) setViewModeState(r[K.view] as ViewMode);
      if (r[K.size]) setFontSizeState(r[K.size] as FontSize);
      if (r[K.font]) setFontFamilyState(r[K.font] as FontFamily);
    });
  }, []);

  const persist = <T,>(key: string, setter: (v: T) => void) => (v: T) => {
    setter(v);
    void chrome.storage.local.set({ [key]: v });
  };

  return {
    viewMode,
    setViewMode: persist(K.view, setViewModeState),
    fontSize,
    setFontSize: persist(K.size, setFontSizeState),
    fontFamily,
    setFontFamily: persist(K.font, setFontFamilyState),
  };
}
