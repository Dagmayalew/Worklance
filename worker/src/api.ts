import type { Env } from './env';
import { isAdmin } from './env';
import { authenticate, type TgUser } from './auth';
import { sendMessage, webAppButton } from './telegram';
import {
  approveJob, closeJob, notifyAdminsNewJob, notifyAdminsReport, rejectJob, rejectReasonText, resolveReport,
} from './moderation';
import { HttpError, appUrl, displayName, esc, intParam, jobDeepLink, json, now, oneOf, skillsList, str, url } from './util';
import { CATEGORIES, JOB_TYPES, LIMITS, WORK_MODES, REJECT_REASONS, type AppStatus } from '../../shared/constants';
import type { Application, Job, JobInput, User } from '../../shared/types';

interface Ctx {
  req: Request;
  env: Env;
  ctx: ExecutionContext;
  url: URL;
  tgUser: TgUser;
  admin: boolean;
  params: string[];
}
type Handler = (c: Ctx) => Promise<Response>;

const routes: Array<[method: string, pattern: RegExp, handler: Handler]> = [];
const route = (method: string, path: string, handler: Handler) =>
  routes.push([method, new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'), handler]);

export async function handleApi(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const u = new URL(req.url);
  const path = u.pathname.slice(4); // strip "/api"
  try {
    for (const [method, re, handler] of routes) {
      if (method !== req.method) continue;
      const m = re.exec(path);
      if (!m) continue;
      const tgUser = await authenticate(req, env);
      const c: Ctx = { req, env, ctx, url: u, tgUser, admin: isAdmin(env, tgUser.id), params: m.slice(1) };
      if (req.method !== 'GET') await ensureActiveUser(c);
      return await handler(c);
    }
    throw new HttpError(404, 'Not found');
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}

/* ---------------- helpers ---------------- */

async function body<T = Record<string, unknown>>(c: Ctx): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

function upsertUser(env: Env, u: TgUser) {
  const t = now();
  return env.DB.prepare(
    `INSERT INTO users (id, username, first_name, last_name, photo_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET username = excluded.username, first_name = excluded.first_name,
       last_name = excluded.last_name, photo_url = COALESCE(excluded.photo_url, users.photo_url), updated_at = excluded.updated_at
     RETURNING *`,
  ).bind(u.id, u.username ?? null, u.first_name ?? '', u.last_name ?? null, u.photo_url ?? null, t, t).first<User>();
}

/** Every write keeps the profile in sync with Telegram and enforces bans. */
async function ensureActiveUser(c: Ctx) {
  const user = await upsertUser(c.env, c.tgUser);
  if (user?.is_banned) throw new HttpError(403, 'Your account has been suspended.');
}

function requireAdmin(c: Ctx) {
  if (!c.admin) throw new HttpError(403, 'Admins only');
}

async function getJob(c: Ctx, id: number): Promise<Job> {
  const job = await c.env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(id).first<Job>();
  if (!job) throw new HttpError(404, 'Job not found');
  return job;
}

async function getOwnJob(c: Ctx, id: number): Promise<Job> {
  const job = await getJob(c, id);
  if (job.owner_id !== c.tgUser.id && !c.admin) throw new HttpError(403, 'Not your job');
  return job;
}

const later = (c: Ctx, p: Promise<unknown>) => c.ctx.waitUntil(p.catch((e) => console.error('background task failed', e)));

function parseJobInput(b: Record<string, unknown>): JobInput {
  return {
    title: str(b.title, 'Title', { min: 5, max: 100, required: true }),
    company: str(b.company, 'Company', { max: 80 }),
    description: str(b.description, 'Description', { min: 40, max: 5000, required: true }),
    category: oneOf(b.category, 'category', CATEGORIES),
    job_type: oneOf(b.job_type, 'job type', Object.keys(JOB_TYPES) as Array<keyof typeof JOB_TYPES>),
    work_mode: oneOf(b.work_mode, 'work mode', Object.keys(WORK_MODES) as Array<keyof typeof WORK_MODES>),
    location: str(b.location, 'Location', { max: 80, required: b.work_mode !== 'remote' }),
    budget: str(b.budget, 'Budget / salary', { max: 60 }),
    skills: skillsList(b.skills),
  };
}

const LIST_COLUMNS = `j.id, j.title, j.company, j.category, j.job_type, j.work_mode, j.location, j.budget, j.skills,
  j.status, j.created_at, j.published_at, substr(j.description, 1, 180) AS snippet`;

const likeEscape = (s: string) => `%${s.replace(/[\\%_]/g, (m) => '\\' + m)}%`;

/* ---------------- profile ---------------- */

route('GET', '/me', async (c) => {
  const user = await upsertUser(c.env, c.tgUser);
  if (!user) throw new HttpError(500, 'Could not load profile');
  const id = user.id;
  const counts = await c.env.DB.prepare(
    `SELECT
      (SELECT COUNT(*) FROM jobs WHERE owner_id = ?1) AS jobs,
      (SELECT COUNT(*) FROM applications WHERE applicant_id = ?1 AND status != 'withdrawn') AS applications,
      (SELECT COUNT(*) FROM saved_jobs WHERE user_id = ?1) AS saved,
      (SELECT COUNT(*) FROM jobs WHERE status = 'pending') AS pending_review`,
  ).bind(id).first<{ jobs: number; applications: number; saved: number; pending_review: number }>();
  const admin = c.admin;
  if (counts && !admin) delete (counts as Partial<typeof counts>).pending_review;
  return json({ user, is_admin: admin, counts });
});

route('PUT', '/me', async (c) => {
  const b = await body(c);
  const user = await c.env.DB.prepare(
    `UPDATE users SET headline = ?, bio = ?, skills = ?, portfolio = ?, updated_at = ? WHERE id = ? RETURNING *`,
  ).bind(
    str(b.headline, 'Headline', { max: 100 }),
    str(b.bio, 'About', { max: 1500 }),
    skillsList(b.skills),
    url(b.portfolio, 'Portfolio link'),
    now(),
    c.tgUser.id,
  ).first<User>();
  return json({ user });
});

/* ---------------- jobs: browse ---------------- */

route('GET', '/jobs', async (c) => {
  const sp = c.url.searchParams;
  const where = [`j.status = 'approved'`, `(j.expires_at IS NULL OR j.expires_at > ?)`];
  const binds: unknown[] = [now()];
  const q = sp.get('q')?.trim().slice(0, 60);
  if (q) {
    const like = likeEscape(q);
    where.push(`(j.title LIKE ? ESCAPE '\\' OR j.company LIKE ? ESCAPE '\\' OR j.skills LIKE ? ESCAPE '\\' OR j.description LIKE ? ESCAPE '\\')`);
    binds.push(like, like, like, like);
  }
  for (const [param, col] of [['category', 'category'], ['type', 'job_type'], ['mode', 'work_mode']] as const) {
    const v = sp.get(param);
    if (v) { where.push(`j.${col} = ?`); binds.push(v); }
  }
  const offset = Math.max(0, Math.min(10_000, Number(sp.get('offset')) || 0));
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLUMNS} FROM jobs j WHERE ${where.join(' AND ')}
     ORDER BY j.published_at DESC, j.id DESC LIMIT ? OFFSET ?`,
  ).bind(...binds, LIMITS.pageSize + 1, offset).all();
  const more = results.length > LIMITS.pageSize;
  return json({ items: results.slice(0, LIMITS.pageSize), next_offset: more ? offset + LIMITS.pageSize : null });
});

route('GET', '/jobs/:id', async (c) => {
  const id = intParam(c.params[0]);
  const uid = c.tgUser.id;
  const job = await c.env.DB.prepare(
    `SELECT j.*, u.first_name AS owner_name, u.username AS owner_username,
       EXISTS(SELECT 1 FROM saved_jobs s WHERE s.user_id = ?1 AND s.job_id = j.id) AS saved,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status != 'withdrawn') AS applicant_count
     FROM jobs j JOIN users u ON u.id = j.owner_id WHERE j.id = ?2`,
  ).bind(uid, id).first<Job & { owner_name: string; owner_username: string | null; saved: number; applicant_count: number }>();
  if (!job) throw new HttpError(404, 'Job not found');
  const isOwner = job.owner_id === uid;
  const publicVisible = ['approved', 'closed', 'expired'].includes(job.status);
  if (!publicVisible && !isOwner && !c.admin) throw new HttpError(404, 'Job not found');

  const myApplication = isOwner ? null : await c.env.DB.prepare(
    'SELECT * FROM applications WHERE job_id = ? AND applicant_id = ?',
  ).bind(id, uid).first<Application>();

  const out: Record<string, unknown> = {
    ...job,
    saved: !!job.saved,
    is_owner: isOwner,
    share_url: jobDeepLink(c.env, id),
    my_application: myApplication ?? null,
  };
  // Poster identity and applicant numbers are private to the poster and admins.
  if (!c.admin) delete out.owner_username;
  if (!isOwner && !c.admin) { delete out.applicant_count; delete out.reviewed_by; delete out.channel_message_id; }
  return json(out);
});

/* ---------------- jobs: post & manage ---------------- */

route('POST', '/jobs', async (c) => {
  const input = parseJobInput(await body(c));
  const uid = c.tgUser.id;
  const t = now();
  if (!c.admin) {
    const usage = await c.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM jobs WHERE owner_id = ?1 AND created_at > ?2) AS today,
        (SELECT COUNT(*) FROM jobs WHERE owner_id = ?1 AND status = 'pending') AS pending`,
    ).bind(uid, t - 86400).first<{ today: number; pending: number }>();
    if (usage && usage.pending >= LIMITS.maxPendingJobs) throw new HttpError(429, `You already have ${usage.pending} jobs waiting for review. Please wait for them first.`);
    if (usage && usage.today >= LIMITS.jobsPerDay) throw new HttpError(429, `You can post up to ${LIMITS.jobsPerDay} jobs per day.`);
  }
  const job = await c.env.DB.prepare(
    `INSERT INTO jobs (owner_id, title, company, description, category, job_type, work_mode, location, budget, skills, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?) RETURNING *`,
  ).bind(uid, input.title, input.company, input.description, input.category, input.job_type, input.work_mode, input.location, input.budget, input.skills, t, t).first<Job>();
  if (!job) throw new HttpError(500, 'Could not create job');
  later(c, notifyAdminsNewJob(c.env, job));
  return json(job, 201);
});

route('PUT', '/jobs/:id', async (c) => {
  const id = intParam(c.params[0]);
  const existing = await getJob(c, id);
  if (existing.owner_id !== c.tgUser.id) throw new HttpError(403, 'Not your job');
  if (existing.status === 'closed') throw new HttpError(409, 'Closed jobs cannot be edited. Post a new one instead.');
  const input = parseJobInput(await body(c));
  // Any edit (including reposting an expired job) goes back through review to prevent bait-and-switch.
  const job = await c.env.DB.prepare(
    `UPDATE jobs SET title = ?, company = ?, description = ?, category = ?, job_type = ?, work_mode = ?, location = ?, budget = ?, skills = ?,
       status = 'pending', reject_reason = NULL, updated_at = ? WHERE id = ? RETURNING *`,
  ).bind(input.title, input.company, input.description, input.category, input.job_type, input.work_mode, input.location, input.budget, input.skills, now(), id).first<Job>();
  if (!job) throw new HttpError(500, 'Could not update job');
  later(c, notifyAdminsNewJob(c.env, job));
  return json(job);
});

route('POST', '/jobs/:id/close', async (c) => {
  const id = intParam(c.params[0]);
  await getOwnJob(c, id);
  const job = await closeJob(c.env, id);
  if (!job) throw new HttpError(409, 'Job is already closed');
  return json(job);
});

route('GET', '/my/jobs', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLUMNS}, j.reject_reason,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status != 'withdrawn') AS applicant_count,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status = 'submitted') AS new_count
     FROM jobs j WHERE j.owner_id = ? ORDER BY j.created_at DESC LIMIT 100`,
  ).bind(c.tgUser.id).all();
  return json({ items: results, next_offset: null });
});

/* ---------------- applications ---------------- */

route('POST', '/jobs/:id/apply', async (c) => {
  const id = intParam(c.params[0]);
  const uid = c.tgUser.id;
  const b = await body(c);
  const cover = str(b.cover_letter, 'Cover letter', { min: 20, max: 3000, required: true });
  const rate = str(b.rate, 'Rate', { max: 60 });
  const job = await getJob(c, id);
  if (job.status !== 'approved' || (job.expires_at && job.expires_at < now())) throw new HttpError(409, 'This job is no longer accepting applications.');
  if (job.owner_id === uid) throw new HttpError(400, "You can't apply to your own job.");
  const t = now();
  const recent = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM applications WHERE applicant_id = ? AND created_at > ?').bind(uid, t - 86400).first<{ n: number }>();
  if ((recent?.n ?? 0) >= LIMITS.applicationsPerDay) throw new HttpError(429, 'Daily application limit reached. Try again tomorrow.');
  // A withdrawn application can be re-submitted; anything else is a duplicate.
  const app = await c.env.DB.prepare(
    `INSERT INTO applications (job_id, applicant_id, cover_letter, rate, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'submitted', ?, ?)
     ON CONFLICT(job_id, applicant_id) DO UPDATE SET cover_letter = excluded.cover_letter, rate = excluded.rate,
       status = 'submitted', updated_at = excluded.updated_at WHERE applications.status = 'withdrawn'
     RETURNING *`,
  ).bind(id, uid, cover, rate, t, t).first<Application>();
  if (!app) throw new HttpError(409, 'You already applied to this job.');

  const applicant = c.tgUser;
  later(c, sendMessage(c.env, job.owner_id,
    `📩 <b>New applicant</b> for <b>${esc(job.title)}</b>\n\n👤 ${esc(displayName(applicant))}${applicant.username ? ` (@${esc(applicant.username)})` : ''}${rate ? `\n💰 ${esc(rate)}` : ''}\n\n${esc(cover.slice(0, 500))}${cover.length > 500 ? '…' : ''}`,
    { inline_keyboard: [[webAppButton('Review applicants', `${appUrl(c.env)}/?view=applicants&job=${id}`)]] },
  ));
  return json(app, 201);
});

route('GET', '/jobs/:id/applications', async (c) => {
  const id = intParam(c.params[0]);
  await getOwnJob(c, id);
  const { results } = await c.env.DB.prepare(
    `SELECT a.*, u.username, u.first_name, u.last_name, u.photo_url, u.headline, u.bio, u.skills, u.portfolio
     FROM applications a JOIN users u ON u.id = a.applicant_id
     WHERE a.job_id = ? AND a.status != 'withdrawn'
     ORDER BY CASE a.status WHEN 'hired' THEN 0 WHEN 'shortlisted' THEN 1 WHEN 'submitted' THEN 2 ELSE 3 END, a.created_at DESC`,
  ).bind(id).all<Application & Pick<User, 'username' | 'first_name' | 'last_name' | 'photo_url' | 'headline' | 'bio' | 'skills' | 'portfolio'>>();
  const items = results.map(({ username, first_name, last_name, photo_url, headline, bio, skills, portfolio, ...a }) => ({
    ...a,
    applicant: { id: a.applicant_id, username, first_name, last_name, photo_url, headline, bio, skills, portfolio },
  }));
  return json({ items, next_offset: null });
});

async function getApplicationForOwner(c: Ctx, appId: number) {
  const row = await c.env.DB.prepare(
    `SELECT a.*, j.owner_id, j.title AS job_title, j.company AS job_company FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = ?`,
  ).bind(appId).first<Application & { owner_id: number; job_title: string; job_company: string }>();
  if (!row) throw new HttpError(404, 'Application not found');
  if (row.owner_id !== c.tgUser.id && !c.admin) throw new HttpError(403, 'Not your job');
  return row;
}

route('POST', '/applications/:id/status', async (c) => {
  const appId = intParam(c.params[0]);
  const { status } = await body<{ status: string }>(c);
  const next = oneOf(status, 'status', ['shortlisted', 'rejected', 'hired', 'submitted'] as const);
  const row = await getApplicationForOwner(c, appId);
  if (row.status === 'withdrawn') throw new HttpError(409, 'The applicant withdrew this application.');
  if (row.status === next) return json({ ...row, status: next });
  await c.env.DB.prepare('UPDATE applications SET status = ?, updated_at = ? WHERE id = ?').bind(next, now(), appId).run();

  const owner = c.tgUser;
  const contact = owner.username ? `@${esc(owner.username)}` : `<a href="tg://user?id=${owner.id}">${esc(displayName(owner))}</a>`;
  const where = `<b>${esc(row.job_title)}</b>${row.job_company ? ` at ${esc(row.job_company)}` : ''}`;
  const messages: Partial<Record<AppStatus, string>> = {
    shortlisted: `⭐ Good news! You've been <b>shortlisted</b> for ${where}.\nThe employer may reach out soon. You can also message them: ${contact}`,
    hired: `🎉 Congratulations! You've been <b>hired</b> for ${where}.\nContact the employer to get started: ${contact}`,
    rejected: `Thanks for applying to ${where}. The employer decided to move forward with other candidates this time. Keep going — new jobs are posted daily!`,
  };
  const msg = messages[next];
  if (msg) {
    later(c, sendMessage(c.env, row.applicant_id, msg, {
      inline_keyboard: [[webAppButton(next === 'rejected' ? 'Browse jobs' : 'Open Worklance', `${appUrl(c.env)}/?view=applications`)]],
    }));
  }
  return json({ ...row, status: next });
});

/** For applicants without a public @username: the bot DMs the employer a tappable mention. */
route('POST', '/applications/:id/contact', async (c) => {
  const row = await getApplicationForOwner(c, intParam(c.params[0]));
  const u = await c.env.DB.prepare('SELECT id, first_name, last_name, username FROM users WHERE id = ?').bind(row.applicant_id).first<User>();
  if (!u) throw new HttpError(404, 'Applicant not found');
  const sent = await sendMessage(c.env, c.tgUser.id,
    `👤 Applicant for <b>${esc(row.job_title)}</b>: <a href="tg://user?id=${u.id}">${esc(displayName(u))}</a>${u.username ? ` (@${esc(u.username)})` : ''}\n\nTap the name to open their profile and start a chat.`);
  if (!sent) throw new HttpError(409, 'Start a chat with the bot first so it can message you.');
  return json({ ok: true });
});

route('POST', '/applications/:id/withdraw', async (c) => {
  const id = intParam(c.params[0]);
  const app = await c.env.DB.prepare(
    `UPDATE applications SET status = 'withdrawn', updated_at = ? WHERE id = ? AND applicant_id = ? AND status IN ('submitted', 'shortlisted') RETURNING *`,
  ).bind(now(), id, c.tgUser.id).first<Application>();
  if (!app) throw new HttpError(409, 'This application cannot be withdrawn.');
  return json(app);
});

route('GET', '/my/applications', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.*, j.title AS job_title, j.status AS job_status, j.company FROM applications a JOIN jobs j ON j.id = a.job_id
     WHERE a.applicant_id = ? ORDER BY a.updated_at DESC LIMIT 100`,
  ).bind(c.tgUser.id).all();
  return json({ items: results, next_offset: null });
});

/* ---------------- saved & reports ---------------- */

route('POST', '/jobs/:id/save', async (c) => {
  const id = intParam(c.params[0]);
  await c.env.DB.prepare('INSERT OR IGNORE INTO saved_jobs (user_id, job_id, created_at) VALUES (?, ?, ?)').bind(c.tgUser.id, id, now()).run();
  return json({ saved: true });
});

route('DELETE', '/jobs/:id/save', async (c) => {
  const id = intParam(c.params[0]);
  await c.env.DB.prepare('DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?').bind(c.tgUser.id, id).run();
  return json({ saved: false });
});

route('GET', '/my/saved', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLUMNS} FROM saved_jobs s JOIN jobs j ON j.id = s.job_id
     WHERE s.user_id = ? AND j.status IN ('approved', 'closed', 'expired') ORDER BY s.created_at DESC LIMIT 100`,
  ).bind(c.tgUser.id).all();
  return json({ items: results, next_offset: null });
});

route('POST', '/jobs/:id/report', async (c) => {
  const id = intParam(c.params[0]);
  const { reason } = await body<{ reason: string }>(c);
  const text = str(reason, 'Reason', { min: 5, max: 500, required: true });
  const job = await getJob(c, id);
  const report = await c.env.DB.prepare(
    'INSERT OR IGNORE INTO reports (job_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?) RETURNING id',
  ).bind(id, c.tgUser.id, text, now()).first<{ id: number }>();
  if (report) later(c, notifyAdminsReport(c.env, report.id, job, text, c.tgUser.id));
  return json({ ok: true });
});

/* ---------------- admin ---------------- */

const adminActor = (c: Ctx) => ({ id: c.tgUser.id, name: displayName(c.tgUser) });

route('GET', '/admin/queue', async (c) => {
  requireAdmin(c);
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLUMNS}, j.owner_id, u.first_name AS owner_name, u.username AS owner_username
     FROM jobs j JOIN users u ON u.id = j.owner_id WHERE j.status = 'pending' ORDER BY j.updated_at ASC LIMIT 100`,
  ).all();
  return json({ items: results, next_offset: null });
});

route('POST', '/admin/jobs/:id/approve', async (c) => {
  requireAdmin(c);
  const job = await approveJob(c.env, intParam(c.params[0]), adminActor(c));
  if (!job) throw new HttpError(409, 'Already reviewed');
  return json(job);
});

route('POST', '/admin/jobs/:id/reject', async (c) => {
  requireAdmin(c);
  const b = await body<{ reason_key?: string; reason?: string }>(c);
  const custom = str(b.reason, 'Reason', { max: 300 });
  if (!custom && !(b.reason_key && b.reason_key in REJECT_REASONS)) throw new HttpError(400, 'Pick or write a reason');
  const job = await rejectJob(c.env, intParam(c.params[0]), adminActor(c), rejectReasonText(b.reason_key ?? '', custom));
  if (!job) throw new HttpError(409, 'Already reviewed');
  return json(job);
});

route('POST', '/admin/jobs/:id/close', async (c) => {
  requireAdmin(c);
  const job = await closeJob(c.env, intParam(c.params[0]), '⛔ <i>This post was removed by moderators.</i>');
  if (!job) throw new HttpError(409, 'Job is already closed');
  return json(job);
});

route('GET', '/admin/reports', async (c) => {
  requireAdmin(c);
  const { results } = await c.env.DB.prepare(
    `SELECT r.*, j.title AS job_title, j.status AS job_status FROM reports r JOIN jobs j ON j.id = r.job_id
     WHERE r.status = 'open' ORDER BY r.created_at ASC LIMIT 100`,
  ).all();
  return json({ items: results, next_offset: null });
});

route('POST', '/admin/reports/:id/resolve', async (c) => {
  requireAdmin(c);
  const { action } = await body<{ action: string }>(c);
  const ok = await resolveReport(c.env, intParam(c.params[0]), oneOf(action, 'action', ['dismiss', 'close_job'] as const));
  if (!ok) throw new HttpError(409, 'Already resolved');
  return json({ ok });
});

route('POST', '/admin/users/:id/ban', async (c) => {
  requireAdmin(c);
  const id = intParam(c.params[0]);
  const { banned } = await body<{ banned: boolean }>(c);
  if (isAdmin(c.env, id)) throw new HttpError(400, "Admins can't be banned");
  await c.env.DB.prepare('UPDATE users SET is_banned = ?, updated_at = ? WHERE id = ?').bind(banned ? 1 : 0, now(), id).run();
  if (banned) {
    // Take down everything the user has live or in review.
    const { results } = await c.env.DB.prepare(`SELECT id FROM jobs WHERE owner_id = ? AND status IN ('pending', 'approved')`).bind(id).all<{ id: number }>();
    later(c, Promise.all(results.map((j) => closeJob(c.env, j.id, '⛔ <i>This post was removed by moderators.</i>'))));
  }
  return json({ ok: true, closed_jobs: banned });
});

route('GET', '/admin/stats', async (c) => {
  requireAdmin(c);
  const t = now();
  const stats = await c.env.DB.prepare(
    `SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS users_7d,
      (SELECT COUNT(*) FROM jobs WHERE status = 'approved') AS live_jobs,
      (SELECT COUNT(*) FROM jobs WHERE status = 'pending') AS pending_jobs,
      (SELECT COUNT(*) FROM jobs WHERE created_at > ?1) AS jobs_7d,
      (SELECT COUNT(*) FROM applications) AS applications,
      (SELECT COUNT(*) FROM applications WHERE created_at > ?1) AS applications_7d,
      (SELECT COUNT(*) FROM applications WHERE status = 'hired') AS hires,
      (SELECT COUNT(*) FROM reports WHERE status = 'open') AS open_reports`,
  ).bind(t - 7 * 86400).first();
  return json(stats);
});
