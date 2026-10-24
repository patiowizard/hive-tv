import { useEffect } from 'react';
import { keepScreenAwake } from '../lib/screen-wake-lock.ts';

export function useScreenWakeLock() {
  useEffect(() => keepScreenAwake(
    document, window, 'wakeLock' in navigator ? navigator.wakeLock : undefined,
  ), []);
}
