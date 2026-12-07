# Worklance

A free hiring & freelancing platform that lives entirely inside Telegram, with no servers to run or pay for.

- **Job seekers** browse, search, save and apply in seconds with their Telegram identity (no sign-up).
- **Employers** post jobs for free, review applicants, shortlist/hire, and message candidates directly.
- **Admins** approve or reject every job before it goes live, from the in-app moderation panel **or** with one tap on the bot's moderation card.

## Architecture: $0/month

| Piece | Runs on | Free tier |
|---|---|---|
| Mini App UI (React + Vite) | Cloudflare Workers Static Assets | unlimited static requests |
| API + bot webhook | Cloudflare Worker (`worker/`) | 100k requests/day |
| Database | Cloudflare D1 (SQLite) | 5 GB, 5M reads/day, 100k writes/day |
| Job expiry | Workers Cron Trigger | included |
| Notifications, channel posts | Telegram Bot API | free |

One `wrangler deploy` ships everything to a single URL. No cold-start VMs, no DB server.

**Auth:** the Mini App sends Telegram's signed `initData`; the Worker validates its HMAC-SHA256 with the bot token ([spec](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)). The bot webhook is protected by Telegram's `secret_token` header.

## Flow

```
Employer posts ──► status: pending ──► bot sends moderation card to admins (Approve / Reject…)
                                         │
              ┌──────── approve ─────────┴──────── reject (preset or custom reason) ──┐
              ▼                                                                       ▼
   live in app + auto-posted to channel                         poster notified with reason + "Edit" button
   (expires after 30 days, owner nudged to repost)              edit ⇒ back to pending
              │
Seeker applies ──► employer DM'd ──► shortlist / hire / decline ──► seeker DM'd (with employer contact)
```

Built-in trust & safety:
- Editing a live job sends it back to review (no bait-and-switch).
- Report button → admins get a card with **Close job / Dismiss**.
- Ban users (their live jobs are closed and the channel posts updated).
- Rate limits: 5 posts/day, 3 pending at once, 30 applications/day.
- Poster's username stays private; applicants get the employer's contact only once shortlisted/hired.

## Deploy (≈10 minutes)

1. **Create the bot**: in [@BotFather](https://t.me/BotFather) run `/newbot` and keep the token. Then `/newapp` to register a Mini App (short name e.g. `app`) pointing at your Worker URL (you can set the URL after step 3).
2. **Cloudflare** (free account):
   ```bash
   npm install
   npx wrangler login
   npx wrangler d1 create worklance        # paste database_id into wrangler.toml
   npm run db:migrate                      # apply schema to the remote D1
   npx wrangler secret put BOT_TOKEN
   npx wrangler secret put WEBHOOK_SECRET  # any long random string
   ```
3. Fill the `[vars]` in `wrangler.toml`: `ADMIN_IDS` (your numeric Telegram id, from [@userinfobot](https://t.me/userinfobot)), `BOT_USERNAME`, `APP_SHORT_NAME`, `APP_URL`. Optionally set `CHANNEL_ID` (add the bot as a channel admin) and `ADMIN_CHAT_ID` (a moderators group).
4. `npm run deploy`
5. Wire the bot (webhook, commands, menu button):
   ```bash
   BOT_TOKEN=... WEBHOOK_SECRET=... APP_URL=https://worklance.<you>.workers.dev npm run setup:bot
   ```
6. Open your bot → **Open Worklance**.

## Local development

```bash
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev                          # builds UI + wrangler dev on :8787
open "http://localhost:8787/?dev=1001"   # DEV_AUTH lets you impersonate user 1001 (an admin in the example)
node scripts/smoke-test.mjs          # 42 end-to-end API checks with real signed initData
```

For UI hot reload, run `npx wrangler dev` and `npm run dev:web` (Vite proxies `/api` to :8787).

`DEV_AUTH` must **never** be set in production.

## Project layout

```
shared/      constants (categories, limits, statuses) + types used by both sides
migrations/  D1 schema
worker/src/  index (router) · api (REST) · bot (webhook/commands/moderation buttons)
             moderation (approve/reject/close/channel/expiry) · auth (initData HMAC) · telegram
web/src/     App (stack navigation, tabs) · screens/* · components/* · tg (Telegram SDK helpers)
scripts/     setup-bot.mjs · smoke-test.mjs
```

## Deliberately left out (for now)

- **Payments/escrow**: the platform is free, and holding money brings licensing and fraud work. Candidates and employers settle directly.
- **Ratings/reviews**: easy to game early on. Add them once there's enough hiring volume.
- **Full-text search (FTS5)**: `LIKE` is fine at this scale. Switch when listings reach tens of thousands.
