import { useCallback, useEffect, useState } from 'react';
import type { AppSettings } from '@/types';
import { DEFAULT_SETTINGS } from '@/constants';
import { getSettings, saveSettings } from '@/lib/storage';

/** Load + persist app settings, with optimistic local state. */
export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void getSettings().then((s) => {
      setSettings(s);
      setLoading(false);
    });
  }, []);

  const update = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  return { settings, loading, update };
}
