/** Keep the visible TV awake without changing the laptop's saved power settings. */
export function keepScreenAwake(
  page: Document,
  browser: Window,
  wakeLock: Pick<WakeLock, 'request'> | undefined,
): () => void {
  if (!wakeLock) return () => {};

  let stopped = false;
  let pending = false;
  let lock: WakeLockSentinel | null = null;

  const release = () => {
    const previous = lock;
    lock = null;
    if (previous) void previous.release().catch(() => {});
  };
  const acquire = async () => {
    if (stopped || pending || page.visibilityState !== 'visible' || (lock && !lock.released)) return;
    pending = true;
    try {
      const acquired = await wakeLock.request('screen');
      // A request can resolve after navigation, tab hiding, or React effect cleanup.
      if (stopped || page.visibilityState !== 'visible') {
        await acquired.release();
        return;
      }
      lock = acquired;
      acquired.addEventListener('release', () => {
        if (lock === acquired) lock = null;
      }, { once: true });
    } catch {
      // Low battery, browser permissions, and OS policy can reject the request.
      // Keep playback running and retry on activation or the next interval.
    } finally {
      pending = false;
    }
  };
  const visibilityChanged = () => {
    if (page.visibilityState === 'visible') void acquire();
    else release();
  };

  page.addEventListener('visibilitychange', visibilityChanged);
  page.addEventListener('pointerdown', acquire);
  page.addEventListener('keydown', acquire);
  browser.addEventListener('focus', acquire);
  browser.addEventListener('pageshow', acquire);
  // Also recover when the OS releases a lock while the page remains visible.
  const retry = browser.setInterval(acquire, 30_000);
  void acquire();

  return () => {
    stopped = true;
    browser.clearInterval(retry);
    page.removeEventListener('visibilitychange', visibilityChanged);
    page.removeEventListener('pointerdown', acquire);
    page.removeEventListener('keydown', acquire);
    browser.removeEventListener('focus', acquire);
    browser.removeEventListener('pageshow', acquire);
    release();
  };
}
