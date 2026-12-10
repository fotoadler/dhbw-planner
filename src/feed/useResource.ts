import { useEffect, useState } from 'react';
import { feedError } from './client';

export function useResource<T>(enabled: boolean, read: () => Promise<T>, retain = false) {
  const [result, setResult] = useState<{ source: () => Promise<T>; value?: T; error?: string }>();
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    if (!retain) setResult(undefined);
    void read().then(
      value => { if (current) setResult({ source: read, value }); },
      cause => { if (current) setResult({ source: read, error: feedError(cause) }); },
    );
    return () => { current = false; };
  }, [enabled, read, refreshKey, retain]);
  const visible = (enabled || retain) && result?.source === read ? result : undefined;
  return { value: visible?.value, error: visible?.error ?? '', retry: () => {
    setResult(undefined);
    setRefreshKey(key => key + 1);
  } };
}
