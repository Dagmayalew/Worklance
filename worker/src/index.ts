import type { Env } from './env';
import { handleApi } from './api';
import { handleWebhook } from './bot';
import { expireJobs } from './moderation';
import { rememberOrigin } from './util';

export default {
  async fetch(req, env, ctx) {
    rememberOrigin(req);
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/api/')) return handleApi(req, env, ctx);
    if (pathname === '/telegram/webhook') return handleWebhook(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(expireJobs(env));
  },
} satisfies ExportedHandler<Env>;
