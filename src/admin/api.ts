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
    const socialMessages: Record<string,string> = {
      instagram_unified_not_configured: 'Configure Unified Login on the server before connecting Instagram.',
      pause_delivery_before_connecting: 'Pause delivery and disable the server send gate before changing the Instagram connection.',
      social_revision_conflict: 'Social changed in another session. Load the latest revision before saving.',
      social_setup_incomplete: 'Complete the Instagram connection, webhook subscription and server delivery setup first.',
      invalid_rule: 'Check the rule name, numeric media ID, message and priority.',
      invalid_keywords: 'Add 1–20 keywords or phrases, up to 80 characters each.',
      https_link_required: 'Use a complete HTTPS link without a username or password.',
      message_too_long: 'The combined private message and link must be under 1,000 characters.',
      invalid_button_message: 'A button needs an HTTPS link, a 1–20 character label and message text under 640 characters.',
      invalid_dates: 'Choose valid dates with the end after the start.',
      rule_not_found: 'This rule no longer exists. Reload Social.',
    };
    if (socialMessages[body.error]) throw new AdminError(response.status,socialMessages[body.error]!);
    throw new AdminError(response.status, messages[response.status] || (body.error === 'invalid_image' ? 'Choose a valid PNG, JPEG or WebP image.' : 'The server could not apply this change. Check your connection and try again.'));
  }
  return body as T;
}

export const jsonRequest = (method: string, body: object): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const loadAdmin = () => adminRequest<PlayerResponse>('/api/admin/settings');
export const saveSlides = (revision: number, slides: SlideConfig[]) => adminRequest<PlayerResponse>('/api/admin/settings', jsonRequest('PUT', { revision, slides }));
