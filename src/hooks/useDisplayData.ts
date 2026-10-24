import { useEffect, useState } from 'react';
import type { DisplayData, DisplayDataSource } from '../data/types.ts';
import { DisplayLockedError } from '../data/api.ts';

/** Bounded recovery: clear immediately on lost authorization, after 15 minutes offline otherwise. */
export function useDisplayData(source: DisplayDataSource, intervalMs: number, initial: DisplayData) {
  const [data, setData] = useState(initial);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    let lastSuccess = Date.now();
    const refresh = async () => {
      try {
        const snapshot = await source.load(controller.signal);
        if (controller.signal.aborted) return;
        lastSuccess = Date.now();
        setData(snapshot);
        setLocked(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof DisplayLockedError) {
          setData(initial);
          setLocked(true);
        } else if (Date.now() - lastSuccess >= 15 * 60_000) {
          setData({
            social: { status: 'unavailable', latest: { instagram: null, linkedin: null } },
            calendar: { status: 'unavailable', events: [] },
            slack: { status: 'unavailable', announcements: [], socialEvents: [] },
          });
        }
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, intervalMs);
      }
    };
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [source, intervalMs, initial]);
  return { data, locked };
}
