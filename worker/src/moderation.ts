import type { Env } from './env';
import { adminIds } from './env';
import { cbButton, editMessage, sendMessage, urlButton, webAppButton } from './telegram';
import { JOB_TTL, appUrl, displayName, esc, jobDeepLink, now, truncate } from './util';
import { JOB_TYPES, WORK_MODES, REJECT_REASONS, type RejectReason } from '../../shared/constants';
import type { Job, User } from '../../shared/types';

const hashtag = (s: string) => '#' + s.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');

function jobMeta(job: Job): string {
  const where = [WORK_MODES[job.work_mode], job.location].filter(Boolean).join(' · ');
  return [
    job.company && `🏢 ${esc(job.company)}`,
    `📍 ${esc(where)}`,
    `🕒 ${JOB_TYPES[job.job_type]}`,
    job.budget && `💰 ${esc(job.budget)}`,
  ].filter(Boolean).join('\n');
}

function jobTags(job: Job): string {
  return [job.category, ...(job.skills ? job.skills.split(',') : [])].map(hashtag).join(' ');
}

function adminCard(job: Job, owner: Pick<User, 'id' | 'first_name' | 'last_name' | 'username'>, footer = ''): string {
  return [
    `🆕 <b>Job #${job.id} awaiting review</b>`,
    '',
    `<b>${esc(job.title)}</b>`,
    jobMeta(job),
    `🏷 ${esc(jobTags(job))}`,
    '',
    esc(truncate(job.description, 1800)),
    '',
    `👤 <a href="tg://user?id=${owner.id}">${esc(displayName(owner))}</a>${owner.username ? ` (@${esc(owner.username)})` : ''} · id <code>${owner.id}</code>`,
    footer ? `\n${footer}` : '',
  ].join('\n').trimEnd();
}

const reviewKeyboard = (jobId: number) => ({
  inline_keyboard: [[cbButton('✅ Approve', `ap:${jobId}`), cbButton('❌ Reject…', `rj:${jobId}`)]],
});

export const rejectKeyboard = (jobId: number) => ({
  inline_keyboard: [
    ...Object.entries(REJECT_REASONS).map(([k, label]) => [cbButton(truncate(label, 48), `rr:${jobId}:${k}`)]),
    [cbButton('« Back', `bk:${jobId}`)],
  ],
});
export { reviewKeyboard };

function reviewChats(env: Env): Array<number | string> {
  if (env.ADMIN_CHAT_ID) return [env.ADMIN_CHAT_ID];
  return [...adminIds(env)];
}

async function loadOwner(env: Env, id: number) {
  return env.DB.prepare('SELECT id, first_name, last_name, username FROM users WHERE id = ?').bind(id).first<Pick<User, 'id' | 'first_name' | 'last_name' | 'username'>>();
}

/** Sends a moderation card to the admin group (or every admin DM). Replaces any previous cards for this job. */
export async function notifyAdminsNewJob(env: Env, job: Job) {
  const owner = await loadOwner(env, job.owner_id);
  if (!owner) return;
  await supersedeReviewCards(env, job.id, '✏️ <i>Edited by the poster — see the newer card.</i>');
  const text = adminCard(job, owner);
  const sent = await Promise.all(reviewChats(env).map((chat) => sendMessage(env, chat, text, reviewKeyboard(job.id))));
  const rows = sent.filter((m): m is NonNullable<typeof m> => !!m);
  if (rows.length) {
    await env.DB.batch(rows.map((m) =>
      env.DB.prepare('INSERT OR REPLACE INTO review_messages (job_id, chat_id, message_id) VALUES (?, ?, ?)').bind(job.id, m.chat.id, m.message_id),
    ));
  }
}

async function supersedeReviewCards(env: Env, jobId: number, note: string) {
  const { results } = await env.DB.prepare('SELECT chat_id, message_id FROM review_messages WHERE job_id = ?').bind(jobId).all<{ chat_id: number; message_id: number }>();
  if (!results.length) return;
  await Promise.all(results.map((r) => editMessage(env, r.chat_id, r.message_id, `Job #${jobId}\n${note}`)));
  await env.DB.prepare('DELETE FROM review_messages WHERE job_id = ?').bind(jobId).run();
}

/** Rewrites every admin's copy of the card with the final decision and removes the buttons. */
async function finalizeReviewCards(env: Env, job: Job, footer: string) {
  const { results } = await env.DB.prepare('SELECT chat_id, message_id FROM review_messages WHERE job_id = ?').bind(job.id).all<{ chat_id: number; message_id: number }>();
  if (!results.length) return;
  const owner = await loadOwner(env, job.owner_id);
  if (!owner) return;
  const text = adminCard(job, owner, footer).replace('🆕', '📋').replace('awaiting review', '');
  await Promise.all(results.map((r) => editMessage(env, r.chat_id, r.message_id, text)));
}

function channelText(job: Job, closedNote?: string): string {
  return [
    `💼 <b>${esc(job.title)}</b>`,
    '',
    jobMeta(job),
    '',
    esc(truncate(job.description, 700)),
    '',
    esc(jobTags(job)),
    closedNote && `\n${closedNote}`,
  ].filter((l) => l !== undefined).join('\n');
}

async function publishToChannel(env: Env, job: Job) {
  if (!env.CHANNEL_ID) return;
  const markup = { inline_keyboard: [[urlButton('📝 Apply in Worklance', jobDeepLink(env, job.id))]] };
  if (job.channel_message_id) {
    const ok = await editMessage(env, env.CHANNEL_ID, job.channel_message_id, channelText(job), markup);
    if (ok) return;
  }
  const msg = await sendMessage(env, env.CHANNEL_ID, channelText(job), markup);
  if (msg) await env.DB.prepare('UPDATE jobs SET channel_message_id = ? WHERE id = ?').bind(msg.message_id, job.id).run();
}

export async function markChannelPostClosed(env: Env, job: Job, note: string) {
  if (!env.CHANNEL_ID || !job.channel_message_id) return;
  await editMessage(env, env.CHANNEL_ID, job.channel_message_id, channelText(job, note));
}

const openJobButton = (env: Env, jobId: number, label = 'Open job') => webAppButton(label, `${appUrl(env)}/?job=${jobId}`);

/** Idempotent: returns null if the job was not pending (someone else already acted). */
export async function approveJob(env: Env, jobId: number, admin: { id: number; name: string }): Promise<Job | null> {
  const t = now();
  const job = await env.DB.prepare(
    `UPDATE jobs SET status = 'approved', reject_reason = NULL, reviewed_by = ?, reviewed_at = ?, published_at = ?, expires_at = ?, updated_at = ?
     WHERE id = ? AND status = 'pending' RETURNING *`,
  ).bind(admin.id, t, t, t + JOB_TTL, t, jobId).first<Job>();
  if (!job) return null;
  await Promise.all([
    finalizeReviewCards(env, job, `✅ <b>Approved</b> by ${esc(admin.name)}`),
    publishToChannel(env, job),
    sendMessage(env, job.owner_id, `✅ Your job <b>${esc(job.title)}</b> is now live on Worklance. We'll ping you when people apply.`, {
      inline_keyboard: [[openJobButton(env, job.id, 'View job')]],
    }),
  ]);
  return job;
}

export async function rejectJob(env: Env, jobId: number, admin: { id: number; name: string }, reason: string): Promise<Job | null> {
  const t = now();
  const job = await env.DB.prepare(
    `UPDATE jobs SET status = 'rejected', reject_reason = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ? AND status = 'pending' RETURNING *`,
  ).bind(reason, admin.id, t, t, jobId).first<Job>();
  if (!job) return null;
  await Promise.all([
    finalizeReviewCards(env, job, `❌ <b>Rejected</b> by ${esc(admin.name)}: ${esc(reason)}`),
    markChannelPostClosed(env, job, '⛔ <i>This post was removed.</i>'),
    sendMessage(env, job.owner_id, `✏️ Your job <b>${esc(job.title)}</b> needs changes before it can go live.\n\n<b>Reason:</b> ${esc(reason)}\n\nEdit it and it will be reviewed again.`, {
      inline_keyboard: [[webAppButton('Edit job', `${appUrl(env)}/?view=edit&job=${job.id}`)]],
    }),
  ]);
  return job;
}

export function rejectReasonText(key: string, custom?: string): string {
  if (custom) return custom;
  return REJECT_REASONS[key as RejectReason] ?? 'Does not meet the posting guidelines';
}

export async function closeJob(env: Env, jobId: number, note = '⛔ <i>This position is closed.</i>'): Promise<Job | null> {
  const job = await env.DB.prepare(
    `UPDATE jobs SET status = 'closed', updated_at = ? WHERE id = ? AND status IN ('approved', 'pending', 'rejected') RETURNING *`,
  ).bind(now(), jobId).first<Job>();
  if (!job) return null;
  await Promise.all([
    markChannelPostClosed(env, job, note),
    supersedeReviewCards(env, job.id, '🗑 <i>Closed before review.</i>'),
  ]);
  return job;
}

/** Cron: expire stale listings, update channel posts, nudge owners to repost. */
export async function expireJobs(env: Env) {
  const { results } = await env.DB.prepare(
    `UPDATE jobs SET status = 'expired', updated_at = ?1 WHERE status = 'approved' AND expires_at < ?1 RETURNING *`,
  ).bind(now()).all<Job>();
  for (const job of results) {
    await markChannelPostClosed(env, job, '⌛ <i>This post has expired.</i>');
    await sendMessage(env, job.owner_id, `⌛ Your job <b>${esc(job.title)}</b> expired after 30 days. Still hiring? Repost it with one tap.`, {
      inline_keyboard: [[webAppButton('Repost', `${appUrl(env)}/?view=edit&job=${job.id}`)]],
    });
  }
}

export async function notifyAdminsReport(env: Env, reportId: number, job: Pick<Job, 'id' | 'title'>, reason: string, reporterId: number) {
  const text = `🚩 <b>Report #${reportId}</b> on job #${job.id} <b>${esc(job.title)}</b>\n\n${esc(reason)}\n\nReporter id <code>${reporterId}</code>`;
  const markup = {
    inline_keyboard: [
      [urlButton('🔍 View job', jobDeepLink(env, job.id))],
      [cbButton('⛔ Close job', `rc:${reportId}`), cbButton('👌 Dismiss', `rd:${reportId}`)],
    ],
  };
  await Promise.all(reviewChats(env).map((c) => sendMessage(env, c, text, markup)));
}

export async function resolveReport(env: Env, reportId: number, action: 'dismiss' | 'close_job'): Promise<boolean> {
  const report = await env.DB.prepare(
    `UPDATE reports SET status = ? WHERE id = ? AND status = 'open' RETURNING job_id`,
  ).bind(action === 'dismiss' ? 'dismissed' : 'actioned', reportId).first<{ job_id: number }>();
  if (!report) return false;
  if (action === 'close_job') {
    const job = await closeJob(env, report.job_id, '⛔ <i>This post was removed by moderators.</i>');
    // Closing resolves every other open report on the same job.
    await env.DB.prepare(`UPDATE reports SET status = 'actioned' WHERE job_id = ? AND status = 'open'`).bind(report.job_id).run();
    if (job) await sendMessage(env, job.owner_id, `⛔ Your job <b>${esc(job.title)}</b> was removed after a report. Reply here if you think this is a mistake.`);
  }
  return true;
}
