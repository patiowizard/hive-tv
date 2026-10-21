import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const LIFETIME_SECONDS = 30 * 24 * 60 * 60;
export const COOKIE_NAME = 'hive_display';

export function equalSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function createSession(key: string, now = Date.now()): string {
  const value = `${Math.floor(now / 1000) + LIFETIME_SECONDS}.${randomBytes(16).toString('base64url')}`;
  return `${value}.${createHmac('sha256', key).update(value).digest('base64url')}`;
}

export function validSession(cookie: string | undefined, key: string, now = Date.now()): boolean {
  if (!cookie || !key) return false;
  const token = cookie.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
  if (!token || token.length > 256) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !/^\d+$/.test(parts[0]!) || !/^[A-Za-z0-9_-]{22}$/.test(parts[1]!)) return false;
  const [expires, nonce, signature] = parts;
  const expiry = Number(expires);
  const seconds = Math.floor(now / 1000);
  if (!Number.isSafeInteger(expiry) || expiry <= seconds || expiry > seconds + LIFETIME_SECONDS) return false;
  const expected = createHmac('sha256', key).update(`${expires}.${nonce}`).digest('base64url');
  return equalSecret(signature!, expected);
}

export function sessionCookie(token: string, secure: boolean): string {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${LIFETIME_SECONDS}${secure ? '; Secure' : ''}`;
}
