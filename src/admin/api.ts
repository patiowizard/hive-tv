import type { PlayerResponse, SlideConfig } from '../data/settings.ts';

export class AdminError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init, signal: AbortSignal.timeout(25_000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Please sign in with the admin access code.',
      409: 'The schedule changed in another session. Reload the saved schedule before saving.',
      413: 'This file is too large. Choose an image under 15 MB.',
      429: 'Too many sign-in attempts. Try again in ten minutes.',
      503: 'Admin access is not configured on this server yet.',
    };
    throw new AdminError(response.status, messages[response.status] || (body.error === 'invalid_image' ? 'Choose a valid PNG, JPEG or WebP image.' : 'The server could not apply this change. Check your connection and try again.'));
  }
  return body as T;
}

export const jsonRequest = (method: string, body: object): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const loadAdmin = () => adminRequest<PlayerResponse>('/api/admin/settings');
export const saveSlides = (revision: number, slides: SlideConfig[]) => adminRequest<PlayerResponse>('/api/admin/settings', jsonRequest('PUT', { revision, slides }));
