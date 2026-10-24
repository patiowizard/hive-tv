import { useEffect, useState } from 'react';
import type { PlayerResponse, PlayerSettings } from '../data/settings.ts';
import { serverClockOffset } from '../lib/player-schedule.ts';

/** Serial polling: unchanged revisions never replace the schedule or restart media. */
export function usePlayerSettings() {
  const [settings, setSettings] = useState<PlayerSettings | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    const refresh = async () => {
      try {
        const sentAt = Date.now();
        const response = await fetch('/api/player', {
          credentials: 'same-origin', cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setSettings(null);
          setLocked(true);
          return;
        }
        if (!response.ok) throw new Error('Player unavailable');
        const result = await response.json() as PlayerResponse;
        if (controller.signal.aborted) return;
        if (!result.settings || !Array.isArray(result.settings.slides) || !result.settings.playback ||
          !Number.isFinite(result.serverTime) || !Number.isFinite(result.settings.playback.startedAt)) {
          throw new Error('Invalid player response');
        }
        setClockOffset(serverClockOffset(result.serverTime, sentAt, Date.now()));
        setSettings(previous => previous?.revision === result.settings.revision ? previous : result.settings);
        setLocked(false);
      } catch {
        // Temporary outages keep the last working schedule without flashing or restarting it.
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 2_000);
      }
    };
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);
  return { settings, clockOffset, locked };
}
