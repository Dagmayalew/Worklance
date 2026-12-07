import type { Env } from './env';
import { HttpError } from './util';

export interface TgUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

const enc = new TextEncoder();
const MAX_AGE = 24 * 3600;

// Derived HMAC key is constant per bot token — cache it per isolate.
let keyCache: { token: string; key: CryptoKey } | null = null;
async function initDataKey(botToken: string): Promise<CryptoKey> {
  if (keyCache?.token === botToken) return keyCache.key;
  const base = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', base, enc.encode(botToken));
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  keyCache = { token: botToken, key };
  return key;
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Validates Telegram Mini App initData (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app). */
export async function verifyInitData(initData: string, botToken: string): Promise<TgUser | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const sig = hex(await crypto.subtle.sign('HMAC', await initDataKey(botToken), enc.encode(dataCheck)));
  if (!safeEqual(sig, hash)) return null;
  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE) return null;
  try {
    const user = JSON.parse(params.get('user') || 'null') as TgUser | null;
    return user && Number.isSafeInteger(user.id) ? user : null;
  } catch {
    return null;
  }
}

export async function authenticate(req: Request, env: Env): Promise<TgUser> {
  const h = req.headers.get('authorization') || '';
  if (h.startsWith('tma ')) {
    const u = await verifyInitData(h.slice(4), env.BOT_TOKEN);
    if (u) return u;
    throw new HttpError(401, 'Session expired. Close and reopen Worklance.');
  }
  if (env.DEV_AUTH === '1' && h.startsWith('dev ')) {
    const id = Number(h.slice(4));
    if (Number.isSafeInteger(id) && id > 0) return { id, first_name: `Dev ${id}`, username: `dev${id}` };
  }
  throw new HttpError(401, 'Please open Worklance inside Telegram.');
}
