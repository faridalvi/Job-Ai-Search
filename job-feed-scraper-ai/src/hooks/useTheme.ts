import { useCallback, useEffect, useState } from 'react';
import type { AppSettings } from '@/types';
import { getSettings, saveSettings } from '@/lib/storage';

type Theme = AppSettings['theme'];

/**
 * Dark/light/system theme controller. Persists the choice in settings and keeps
 * the <html class="dark"> flag in sync (Tailwind `darkMode: 'class'`).
 */
export function useTheme(): { theme: Theme; setTheme: (t: Theme) => void } {
  const [theme, setThemeState] = useState<Theme>('system');

  const apply = useCallback((t: Theme) => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = t === 'dark' || (t === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', dark);
  }, []);

  useEffect(() => {
    void getSettings().then((s) => {
      setThemeState(s.theme);
      apply(s.theme);
    });
    // React to OS theme changes while on "system".
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => apply(theme);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTheme = useCallback(
    (t: Theme) => {
      setThemeState(t);
      apply(t);
      void getSettings().then((s) => saveSettings({ ...s, theme: t }));
    },
    [apply],
  );

  return { theme, setTheme };
}
