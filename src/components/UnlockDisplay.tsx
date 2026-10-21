import { useState } from 'react';
import type { FormEvent } from 'react';
import { EdgeDecor } from './Decor.tsx';

export function UnlockDisplay() {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function unlock(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/session', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: key }), signal: AbortSignal.timeout(8_000),
      });
      setKey('');
      if (!response.ok) {
        setError(response.status === 429 ? 'Too many attempts. Try again in ten minutes.' : 'Could not unlock. Check the display access code.');
        return;
      }
      window.location.reload();
    } catch { setError('Cannot reach the display server. Try again.'); }
    finally { setBusy(false); }
  }
  return (
    <main className="unlock">
      <EdgeDecor />
      <form onSubmit={unlock} className="unlock__form">
        <h1>Unlock the display</h1>
        <label htmlFor="display-code">Display access code</label>
        <input id="display-code" type="password" autoComplete="current-password" value={key} onChange={event => setKey(event.target.value)} required disabled={busy} />
        <button disabled={busy} type="submit">{busy ? 'Unlocking…' : 'Unlock'}</button>
        <p role="status">{error}</p>
      </form>
    </main>
  );
}
