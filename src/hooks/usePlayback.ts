import { useCallback, useEffect, useRef, useState } from 'react';
import { positionAt } from '../lib/schedule.ts';
import type { Position, Timing } from '../lib/schedule.ts';

const TICK_MS = 100;

export interface Playback {
  position: Position;
  paused: boolean;
  /** Milliseconds since the loop started; reads the clock, so call it from handlers or timers. */
  getElapsedMs: () => number;
  seek: (elapsedMs: number) => void;
  togglePause: () => void;
}

/**
 * Wall-clock playback. Elapsed time is measured from timestamps rather than
 * counted in timer ticks, so a throttled or suspended browser lands on the
 * right slide when it wakes. React only re-renders when the slide or fade
 * state actually changes.
 */
export function usePlayback(timing: Timing, startElapsedMs: number, startPaused: boolean): Playback {
  const clock = useRef({ base: startElapsedMs, startedAt: startPaused ? null : Date.now() });
  const timingRef = useRef(timing);
  timingRef.current = timing;

  const read = useCallback(() => {
    const { base, startedAt } = clock.current;
    return startedAt === null ? base : base + Math.max(0, Date.now() - startedAt);
  }, []);

  const [position, setPosition] = useState(() => positionAt(startElapsedMs, timing));
  const [paused, setPaused] = useState(startPaused);

  const refresh = useCallback(() => {
    const next = positionAt(read(), timingRef.current);
    setPosition((prev) =>
      prev.loop === next.loop &&
      prev.slideIndex === next.slideIndex &&
      (prev.fadeProgress === null) === (next.fadeProgress === null)
        ? prev
        : next,
    );
  }, [read]);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(refresh, TICK_MS);
    return () => window.clearInterval(id);
  }, [paused, refresh]);

  // A change of timing (shortened preview, reduced motion) is applied immediately.
  useEffect(refresh, [timing, refresh]);

  const seek = useCallback(
    (elapsedMs: number) => {
      const wasRunning = clock.current.startedAt !== null;
      clock.current = { base: Math.max(0, elapsedMs), startedAt: wasRunning ? Date.now() : null };
      refresh();
    },
    [refresh],
  );

  const togglePause = useCallback(() => {
    const { startedAt } = clock.current;
    clock.current = startedAt === null ? { base: clock.current.base, startedAt: Date.now() } : { base: read(), startedAt: null };
    setPaused(startedAt !== null);
  }, [read]);

  return { position, paused, getElapsedMs: read, seek, togglePause };
}
