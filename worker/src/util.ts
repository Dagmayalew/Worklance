import type { Env } from './env';
import { LIMITS } from '../../shared/constants';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const now = () => Math.floor(Date.now() / 1000);
export const JOB_TTL = LIMITS.jobTtlDays * 86400;

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const esc = (s: string | null | undefined) =>
  (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Public base URL of the Mini App. Falls back to the current request origin. */
let originFallback = '';
export function rememberOrigin(req: Request) {
  if (!originFallback) originFallback = new URL(req.url).origin;
}
export function appUrl(env: Env): string {
  return (env.APP_URL || originFallback).replace(/\/$/, '');
}

/** Link that opens a job inside Telegram — usable in channel posts and share sheets. */
export function jobDeepLink(env: Env, jobId: number): string {
  if (env.BOT_USERNAME && env.APP_SHORT_NAME) return `https://t.me/${env.BOT_USERNAME}/${env.APP_SHORT_NAME}?startapp=job_${jobId}`;
  if (env.BOT_USERNAME) return `https://t.me/${env.BOT_USERNAME}?start=job_${jobId}`;
  return `${appUrl(env)}/?job=${jobId}`;
}

export function displayName(u: { first_name?: string | null; last_name?: string | null }) {
  return [u.first_name, u.last_name].filter(Boolean).join(' ') || 'User';
}

/* ---------- input validation ---------- */
export function str(v: unknown, field: string, opts: { min?: number; max: number; required?: boolean }): string {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : null;
  if (s === null) throw new HttpError(400, `${field} must be text`);
  if (!s && opts.required) throw new HttpError(400, `${field} is required`);
  if (s && opts.min && s.length < opts.min) throw new HttpError(400, `${field} must be at least ${opts.min} characters`);
  if (s.length > opts.max) throw new HttpError(400, `${field} must be at most ${opts.max} characters`);
  return s;
}

export function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T {
  if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
  throw new HttpError(400, `Invalid ${field}`);
}

export function skillsList(v: unknown): string {
  const raw = str(v, 'Skills', { max: 400 });
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of raw.split(/[,\n#]/)) {
    const t = s.trim().slice(0, 30);
    if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); }
    if (out.length === 10) break;
  }
  return out.join(',');
}

export function url(v: unknown, field: string): string {
  const s = str(v, field, { max: 200 });
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch { /* fallthrough */ }
  throw new HttpError(400, `${field} must be a valid http(s) link`);
}

export function intParam(v: string | undefined | null, field = 'id'): number {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(400, `Invalid ${field}`);
  return n;
}
