import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const LIFETIME_SECONDS = 30 * 24 * 60 * 60;
export const COOKIE_NAME = 'hive_display';
export const ADMIN_COOKIE_NAME = 'hive_admin';

export function equalSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function createSession(key: string, now = Date.now(), realm: 'display' | 'admin' = 'display'): string {
  const value = `${Math.floor(now / 1000) + LIFETIME_SECONDS}.${randomBytes(16).toString('base64url')}`;
  return `${value}.${createHmac('sha256', key).update(`${realm}:${value}`).digest('base64url')}`;
}

export function validSession(cookie: string | undefined, key: string, now = Date.now(), realm: 'display' | 'admin' = 'display'): boolean {
  if (!cookie || !key) return false;
  const name = realm === 'admin' ? ADMIN_COOKIE_NAME : COOKIE_NAME;
  const token = cookie.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  if (!token || token.length > 256) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !/^\d+$/.test(parts[0]!) || !/^[A-Za-z0-9_-]{22}$/.test(parts[1]!)) return false;
  const [expires, nonce, signature] = parts;
  const expiry = Number(expires);
  const seconds = Math.floor(now / 1000);
  if (!Number.isSafeInteger(expiry) || expiry <= seconds || expiry > seconds + LIFETIME_SECONDS) return false;
  const expected = createHmac('sha256', key).update(`${realm}:${expires}.${nonce}`).digest('base64url');
  return equalSecret(signature!, expected);
}

export function sessionCookie(token: string, secure: boolean, realm: 'display' | 'admin' = 'display'): string {
  const name = realm === 'admin' ? ADMIN_COOKIE_NAME : COOKIE_NAME;
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${LIFETIME_SECONDS}${secure ? '; Secure' : ''}`;
}

export function clearAdminCookie(secure: boolean): string {
  return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;
}
