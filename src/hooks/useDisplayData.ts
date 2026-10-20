import { useEffect, useState } from 'react';
import type { DisplayData, DisplayDataSource } from '../data/types.ts';

/** Polls the data source. A failed refresh keeps the last good snapshot; it never blanks the display. */
export function useDisplayData(source: DisplayDataSource, intervalMs: number, initial: DisplayData): DisplayData {
  const [data, setData] = useState(initial);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      source.load(controller.signal).then(setData, () => {});
    };
    refresh();
    const id = window.setInterval(refresh, intervalMs);
    return () => {
      controller.abort();
      window.clearInterval(id);
    };
  }, [source, intervalMs]);
  return data;
}
