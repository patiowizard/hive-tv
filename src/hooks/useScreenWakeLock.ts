import { useEffect, useState } from 'react';
import { keepScreenAwake } from '../lib/screen-wake-lock.ts';
import type { ScreenWakeLockStatus } from '../lib/screen-wake-lock.ts';

export function useScreenWakeLock() {
  const [status, setStatus] = useState<ScreenWakeLockStatus>({ state: 'requesting' });
  useEffect(() => keepScreenAwake(
    document, window, 'wakeLock' in navigator ? navigator.wakeLock : undefined, setStatus,
  ), []);
  return status;
}
