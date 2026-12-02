import { useCallback, useEffect, useState } from 'react';

export type AppTheme = 'light' | 'book-dark';
const KEY = 'novelvoice-theme';

function applyTheme(theme: AppTheme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'book-dark');
  if (theme === 'book-dark') root.setAttribute('data-theme', 'book-dark');
  else root.removeAttribute('data-theme');
}

export function useTheme() {
  const [theme, setThemeState] = useState<AppTheme>(() => {
    try {
      const s = localStorage.getItem(KEY);
      if (s === 'book-dark' || s === 'light') return s;
    } catch {
      /* no-op */
    }
    return 'light';
  });

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* no-op */
    }
  }, [theme]);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* no-op */
    }
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'book-dark' ? 'light' : 'book-dark'), [theme, setTheme]);

  return { theme, isDark: theme === 'book-dark', setTheme, toggleTheme };
}
