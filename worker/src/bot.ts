import type { Env } from './env';
import { isAdmin } from './env';
import { tg, sendMessage, webAppButton } from './telegram';
import { approveJob, rejectJob, rejectKeyboard, rejectReasonText, resolveReport, reviewKeyboard } from './moderation';
import { appUrl, displayName, json } from './util';

interface TgFrom { id: number; first_name: string; last_name?: string; username?: string }
interface Update {
  message?: { message_id: number; chat: { id: number; type: string }; from?: TgFrom; text?: string };
  callback_query?: {
    id: string;
    from: TgFrom;
    data?: string;
    message?: { message_id: number; chat: { id: number } };
  };
}

export async function handleWebhook(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (req.method !== 'POST' || req.headers.get('x-telegram-bot-api-secret-token') !== env.WEBHOOK_SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  const update = (await req.json()) as Update;
  // Ack Telegram immediately; do the work in the background so retries never pile up.
  ctx.waitUntil(processUpdate(env, update).catch((e) => console.error('update failed', e)));
  return json({ ok: true });
}

async function processUpdate(env: Env, u: Update) {
  if (u.callback_query) return onCallback(env, u.callback_query);
  const m = u.message;
  if (!m?.text || !m.from) return;
  const [cmd, payload = ''] = m.text.trim().split(/\s+/, 2);
  const base = appUrl(env);

  switch (cmd.replace(/@\w+$/, '')) {
    case '/start': {
      const job = /^job_(\d+)$/.exec(payload);
      if (job) {
        return sendMessage(env, m.chat.id, '👇 Tap below to view this job.', {
          inline_keyboard: [[webAppButton('💼 View job', `${base}/?job=${job[1]}`)]],
        });
      }
      return sendMessage(env, m.chat.id,
        `👋 <b>Welcome to Worklance</b> — the free job board inside Telegram.\n\n` +
        `🔎 <b>Looking for work?</b> Browse jobs and apply in seconds with your Telegram profile.\n` +
        `📢 <b>Hiring?</b> Post a job for free. Every post is reviewed by our team to keep the board scam-free.\n\n` +
        `No fees. No sign-up. Everything happens right here.`,
        {
          inline_keyboard: [
            [webAppButton('🔎 Find jobs', `${base}/`)],
            [webAppButton('📢 Post a job', `${base}/?view=post`)],
          ],
        });
    }
    case '/post':
      return sendMessage(env, m.chat.id, 'Post a job for free 👇', { inline_keyboard: [[webAppButton('📢 Post a job', `${base}/?view=post`)]] });
    case '/my':
      return sendMessage(env, m.chat.id, 'Your jobs and applications 👇', { inline_keyboard: [[webAppButton('📂 My activity', `${base}/?view=my`)]] });
    case '/pending': {
      if (!isAdmin(env, m.from.id)) return;
      const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'pending'`).first<{ n: number }>();
      const reports = await env.DB.prepare(`SELECT COUNT(*) AS n FROM reports WHERE status = 'open'`).first<{ n: number }>();
      return sendMessage(env, m.chat.id, `🛡 <b>${r?.n ?? 0}</b> jobs awaiting review · <b>${reports?.n ?? 0}</b> open reports`, {
        inline_keyboard: [[webAppButton('Open admin panel', `${base}/?view=admin`)]],
      });
    }
    case '/help':
    default:
      if (m.chat.type !== 'private') return;
      return sendMessage(env, m.chat.id,
        `<b>Worklance commands</b>\n/start — open the job board\n/post — post a job\n/my — your jobs & applications` +
        (isAdmin(env, m.from.id) ? `\n/pending — moderation queue` : ''));
  }
}

async function onCallback(env: Env, q: NonNullable<Update['callback_query']>) {
  const answer = (text?: string, alert = false) => tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text, show_alert: alert });
  if (!isAdmin(env, q.from.id)) return answer('Only moderators can do this.', true);

  const [action, idStr, extra] = (q.data ?? '').split(':');
  const id = Number(idStr);
  if (!Number.isSafeInteger(id)) return answer();
  const admin = { id: q.from.id, name: displayName(q.from) };
  const msg = q.message;

  switch (action) {
    case 'ap': {
      const job = await approveJob(env, id, admin);
      return answer(job ? '✅ Approved and published' : 'Already reviewed by someone else');
    }
    case 'rj':
      if (msg) await tg(env, 'editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: rejectKeyboard(id) });
      return answer('Pick a reason');
    case 'bk':
      if (msg) await tg(env, 'editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: reviewKeyboard(id) });
      return answer();
    case 'rr': {
      const job = await rejectJob(env, id, admin, rejectReasonText(extra ?? ''));
      return answer(job ? '❌ Rejected — poster notified' : 'Already reviewed by someone else');
    }
    case 'rc':
    case 'rd': {
      const ok = await resolveReport(env, id, action === 'rc' ? 'close_job' : 'dismiss');
      if (msg) await tg(env, 'editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } });
      return answer(ok ? (action === 'rc' ? '⛔ Job closed' : '👌 Dismissed') : 'Already resolved');
    }
    default:
      return answer();
  }
}
