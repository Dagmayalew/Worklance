export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  ADMIN_IDS: string;
  ADMIN_CHAT_ID?: string;
  CHANNEL_ID?: string;
  BOT_USERNAME?: string;
  APP_SHORT_NAME?: string;
  APP_URL?: string;
  DEV_AUTH?: string;
}

let adminCache: { raw: string; ids: Set<number> } | null = null;
export function adminIds(env: Env): Set<number> {
  if (adminCache?.raw !== env.ADMIN_IDS) {
    const ids = new Set((env.ADMIN_IDS || '').split(',').map((s) => Number(s.trim())).filter(Number.isSafeInteger).filter((n) => n > 0));
    adminCache = { raw: env.ADMIN_IDS, ids };
  }
  return adminCache.ids;
}
export const isAdmin = (env: Env, userId: number) => adminIds(env).has(userId);
