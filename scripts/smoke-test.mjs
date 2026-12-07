// End-to-end API smoke test against `wrangler dev` (local D1).
// Usage: npm run dev   (in another shell)  then  node scripts/smoke-test.mjs
// Reads BOT_TOKEN from .dev.vars to sign real Telegram initData; admin = first id in ADMIN_IDS.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:8787';
const vars = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const ADMIN = Number(vars.ADMIN_IDS.split(',')[0]);

function initData(user, authDate = Math.floor(Date.now() / 1000)) {
  const p = new URLSearchParams({ auth_date: String(authDate), query_id: 'AAE', user: JSON.stringify(user) });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(vars.BOT_TOKEN).digest();
  p.set('hash', createHmac('sha256', secret).update(dcs).digest('hex'));
  return p.toString();
}

const run = Date.now() % 100000;
const users = {
  admin: { id: ADMIN, first_name: 'Admin' },
  employer: { id: 500000 + run, first_name: 'Eve', username: 'eve_hires' },
  freelancer: { id: 600000 + run, first_name: 'Fred' },
};

async function call(who, method, path, body, auth) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { authorization: auth ?? `tma ${initData(users[who])}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

let failures = 0;
function check(name, cond, extra) {
  console.log(`${cond ? '✓' : '✗'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra) : ''}`);
  if (!cond) failures++;
}

const job = { title: 'React Native developer', company: 'Acme', description: 'Build and ship a cross platform mobile app with offline sync and push.', category: 'Development', job_type: 'freelance', work_mode: 'remote', location: '', budget: '$2,000 fixed', skills: 'React Native, TypeScript, react native' };

let r = await call('employer', 'GET', '/me', null, 'tma bogus=1&hash=abc');
check('rejects forged initData', r.status === 401, r);
r = await call('employer', 'GET', '/me', null, `tma ${initData(users.employer, 1000)}`);
check('rejects expired initData', r.status === 401, r);
r = await call('employer', 'GET', '/me');
check('valid initData → profile', r.status === 200 && r.data.user.id === users.employer.id && !r.data.is_admin, r);
await call('freelancer', 'GET', '/me');
r = await call('admin', 'GET', '/me');
check('admin flagged', r.data.is_admin === true, r);

r = await call('employer', 'POST', '/jobs', { ...job, title: 'x' });
check('validates title', r.status === 400, r);
r = await call('employer', 'POST', '/jobs', { ...job, work_mode: 'onsite' });
check('onsite requires location', r.status === 400, r);
r = await call('employer', 'POST', '/jobs', job);
check('creates pending job', r.status === 201 && r.data.status === 'pending', r);
check('dedupes skills', r.data.skills === 'React Native,TypeScript', r.data.skills);
const id = r.data.id;

r = await call('freelancer', 'GET', `/jobs/${id}`);
check('pending job hidden from public', r.status === 404, r);
r = await call('freelancer', 'GET', '/jobs');
check('pending job not listed', !r.data.items.some((j) => j.id === id), r);
r = await call('freelancer', 'POST', `/jobs/${id}/apply`, { cover_letter: 'I have shipped five RN apps to production.' });
check('cannot apply before approval', r.status === 409, r);
r = await call('freelancer', 'POST', `/admin/jobs/${id}/approve`);
check('non-admin cannot approve', r.status === 403, r);

r = await call('admin', 'GET', '/admin/queue');
check('admin queue has job', r.data.items.some((j) => j.id === id), r);
r = await call('admin', 'POST', `/admin/jobs/${id}/approve`);
check('admin approves', r.status === 200 && r.data.status === 'approved' && r.data.expires_at > 0, r);
r = await call('admin', 'POST', `/admin/jobs/${id}/approve`);
check('approve is idempotent', r.status === 409, r);

r = await call('freelancer', 'GET', `/jobs?q=${encodeURIComponent('native')}&mode=remote`);
check('search finds approved job', r.data.items.some((j) => j.id === id), r);
r = await call('freelancer', 'GET', `/jobs?q=${encodeURIComponent('100%')}`);
check('LIKE wildcards escaped', r.status === 200 && !r.data.items.some((j) => j.id === id), r);
r = await call('freelancer', 'GET', `/jobs/${id}`);
check('public detail hides applicant count & owner username', r.status === 200 && r.data.applicant_count === undefined && r.data.owner_username === undefined, r);

r = await call('employer', 'POST', `/jobs/${id}/apply`, { cover_letter: 'Applying to my own job, should fail.' });
check('owner cannot self-apply', r.status === 400, r);
r = await call('freelancer', 'POST', `/jobs/${id}/apply`, { cover_letter: 'short' });
check('cover letter min length', r.status === 400, r);
r = await call('freelancer', 'POST', `/jobs/${id}/apply`, { cover_letter: 'I have shipped five RN apps to production.', rate: '$25/h' });
check('applies', r.status === 201 && r.data.status === 'submitted', r);
const appId = r.data.id;
r = await call('freelancer', 'POST', `/jobs/${id}/apply`, { cover_letter: 'I have shipped five RN apps to production.' });
check('no duplicate application', r.status === 409, r);

r = await call('freelancer', 'GET', `/jobs/${id}/applications`);
check('only owner sees applicants', r.status === 403, r);
r = await call('employer', 'GET', `/jobs/${id}/applications`);
check('owner sees applicant with profile', r.data.items?.[0]?.applicant?.first_name === 'Fred', r);
r = await call('freelancer', 'POST', `/applications/${appId}/status`, { status: 'hired' });
check('applicant cannot change own status', r.status === 403, r);
r = await call('employer', 'POST', `/applications/${appId}/status`, { status: 'shortlisted' });
check('owner shortlists', r.status === 200 && r.data.status === 'shortlisted', r);

r = await call('freelancer', 'POST', `/applications/${appId}/withdraw`);
check('withdraw', r.data.status === 'withdrawn', r);
r = await call('freelancer', 'POST', `/jobs/${id}/apply`, { cover_letter: 'Changed my mind, I am very interested!' });
check('re-apply after withdraw', r.status === 201 && r.data.id === appId && r.data.status === 'submitted', r);

r = await call('freelancer', 'POST', `/jobs/${id}/save`);
r = await call('freelancer', 'GET', '/my/saved');
check('saved list', r.data.items.some((j) => j.id === id), r);
r = await call('freelancer', 'GET', '/my/applications');
check('my applications', r.data.items.some((a) => a.job_id === id && a.job_title), r);

r = await call('employer', 'PUT', `/jobs/${id}`, { ...job, budget: '$2,500 fixed' });
check('edit sends live job back to review', r.data.status === 'pending', r);
r = await call('admin', 'POST', `/admin/jobs/${id}/reject`, {});
check('reject needs reason', r.status === 400, r);
r = await call('admin', 'POST', `/admin/jobs/${id}/reject`, { reason_key: 'incomplete' });
check('reject with preset reason', r.data.status === 'rejected' && r.data.reject_reason.startsWith('Missing'), r);
r = await call('employer', 'GET', '/my/jobs');
check('owner sees rejection reason', r.data.items.find((j) => j.id === id)?.reject_reason?.startsWith('Missing'), r);
await call('employer', 'PUT', `/jobs/${id}`, job);
await call('admin', 'POST', `/admin/jobs/${id}/approve`);

r = await call('freelancer', 'POST', `/jobs/${id}/report`, { reason: 'Asks for an upfront fee' });
check('report', r.status === 200, r);
r = await call('admin', 'GET', '/admin/reports');
const rep = r.data.items.find((x) => x.job_id === id);
check('report visible to admin', !!rep, r);
r = await call('admin', 'POST', `/admin/reports/${rep.id}/resolve`, { action: 'close_job' });
check('resolve report closes job', r.status === 200, r);
r = await call('freelancer', 'GET', `/jobs/${id}`);
check('closed job still viewable, not open', r.data.status === 'closed', r);

r = await call('admin', 'POST', `/admin/users/${users.employer.id}/ban`, { banned: true });
check('ban', r.status === 200, r);
r = await call('employer', 'POST', '/jobs', job);
check('banned user cannot post', r.status === 403, r);
await call('admin', 'POST', `/admin/users/${users.employer.id}/ban`, { banned: false });

r = await call('admin', 'GET', '/admin/stats');
check('stats', typeof r.data.users === 'number', r);

const page = await fetch(`${BASE}/some/client/route`);
check('SPA fallback serves index.html', page.status === 200 && (await page.text()).includes('<div id="root">'));

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
