import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useMe, useNav, useOnRefocus } from '../nav';
import { MainAction } from '../components/MainAction';
import { AppStatusBadge, Chips, ErrorBox, JobStatusBadge, Spinner } from '../components/ui';
import { JOB_TYPES, REJECT_REASONS, WORK_MODES } from '../../../shared/constants';
import type { JobDetail as Job } from '../../../shared/types';
import { splitSkills, timeAgo } from '../format';
import { confirmDialog, haptic, openTelegramLink } from '../tg';

export function JobDetail({ id }: { id: number }) {
  const nav = useNav();
  const me = useMe();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const load = useCallback(() => {
    setError('');
    api.job(id).then(setJob).catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);
  useOnRefocus(load);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await fn();
      haptic.success();
      nav.toast(success);
      load();
      nav.refreshMe();
    } catch (e) {
      haptic.error();
      nav.toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="screen"><ErrorBox message={error} onRetry={load} /></div>;
  if (!job) return <div className="screen"><Spinner /></div>;

  const app = job.my_application;
  const canApply = !job.is_owner && job.status === 'approved' && (!app || app.status === 'withdrawn');
  const isAdmin = me.is_admin;

  const toggleSave = () => {
    haptic.tap();
    const next = !job.saved;
    setJob({ ...job, saved: next }); // optimistic
    api.save(job.id, next).catch(() => setJob((j) => j && { ...j, saved: !next }));
  };
  const share = () => openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(job.share_url)}&text=${encodeURIComponent(`💼 ${job.title}${job.company ? ` — ${job.company}` : ''}`)}`);

  return (
    <div className="screen">
      {job.is_owner && <OwnerBanner job={job} />}

      <div className="card">
        <div className="row between">
          <h2 className="job-detail-title">{job.title}</h2>
          {(job.is_owner || isAdmin) && <JobStatusBadge status={job.status} />}
        </div>
        <div className="muted">{[job.company, WORK_MODES[job.work_mode], job.location].filter(Boolean).join(' · ')}</div>
        <div className="row gap wrap meta">
          <span className="tag">{JOB_TYPES[job.job_type]}</span>
          {job.budget && <span className="tag money">💰 {job.budget}</span>}
          <span className="tag">{job.category}</span>
        </div>
        <Chips items={splitSkills(job.skills)} />
        <div className="muted small">Posted by {job.owner_name} · {timeAgo(job.published_at ?? job.created_at)}</div>
      </div>

      <div className="card">
        <h3>About the job</h3>
        <p className="prewrap">{job.description}</p>
      </div>

      {app && app.status !== 'withdrawn' && (
        <div className="card">
          <div className="row between"><h3>Your application</h3><AppStatusBadge status={app.status} /></div>
          <p className="prewrap muted">{app.cover_letter}</p>
          {(app.status === 'submitted' || app.status === 'shortlisted') && (
            <button className="btn danger-text" disabled={busy} onClick={async () => {
              if (await confirmDialog('Withdraw your application?')) run(() => api.withdraw(app.id), 'Application withdrawn');
            }}>Withdraw application</button>
          )}
        </div>
      )}

      {!job.is_owner && job.status !== 'approved' && (
        <div className="notice">This job is no longer accepting applications.</div>
      )}

      <div className="row gap">
        {!job.is_owner && <button className="btn grow" onClick={toggleSave}>{job.saved ? '★ Saved' : '☆ Save'}</button>}
        {job.status === 'approved' && <button className="btn grow" onClick={share}>↗ Share</button>}
        {!job.is_owner && !isAdmin && <button className="btn grow" onClick={() => setReporting(true)}>⚑ Report</button>}
      </div>

      {job.is_owner && (
        <div className="stack">
          <button className="btn block" onClick={() => nav.push({ name: 'applicants', id: job.id })}>
            👥 Applicants ({job.applicant_count ?? 0})
          </button>
          {job.status !== 'closed' && (
            <button className="btn block" onClick={() => nav.push({ name: 'post', id: job.id })}>
              ✏️ {job.status === 'expired' ? 'Repost' : 'Edit'} {job.status === 'approved' && <span className="muted small">(goes back to review)</span>}
            </button>
          )}
          {['approved', 'pending', 'rejected'].includes(job.status) && (
            <button className="btn block danger-text" disabled={busy} onClick={async () => {
              if (await confirmDialog('Close this job? It will stop accepting applications.')) run(() => api.closeJob(job.id), 'Job closed');
            }}>Close job</button>
          )}
        </div>
      )}

      {isAdmin && !job.is_owner && (
        <AdminPanel job={job} busy={busy} rejecting={rejecting} setRejecting={setRejecting} run={run} />
      )}

      {reporting && <ReportSheet jobId={job.id} onClose={() => setReporting(false)} />}

      <MainAction
        visible={canApply}
        text={app?.status === 'withdrawn' ? 'Apply again' : 'Apply now'}
        onClick={() => nav.push({ name: 'apply', id: job.id })}
      />
      <MainAction
        visible={job.is_owner && (job.applicant_count ?? 0) > 0}
        text={`Review ${job.applicant_count} applicant${job.applicant_count === 1 ? '' : 's'}`}
        onClick={() => nav.push({ name: 'applicants', id: job.id })}
      />
    </div>
  );
}

function OwnerBanner({ job }: { job: Job }) {
  if (job.status === 'pending') return <div className="notice warn">⏳ Under review. You’ll get a message from the bot as soon as it’s approved.</div>;
  if (job.status === 'rejected') return <div className="notice bad">✏️ Needs changes: {job.reject_reason}. Edit the job to resubmit.</div>;
  if (job.status === 'expired') return <div className="notice">⌛ Expired. Repost it to keep hiring.</div>;
  if (job.status === 'closed') return <div className="notice">This job is closed.</div>;
  return <div className="notice ok">✅ Live — visible to everyone{job.expires_at ? ` until ${new Date(job.expires_at * 1000).toLocaleDateString()}` : ''}.</div>;
}

function AdminPanel({ job, busy, rejecting, setRejecting, run }: {
  job: Job; busy: boolean; rejecting: boolean; setRejecting: (v: boolean) => void;
  run: (fn: () => Promise<unknown>, success: string) => Promise<void>;
}) {
  const [reasonKey, setReasonKey] = useState('');
  const [custom, setCustom] = useState('');
  return (
    <div className="card admin-card">
      <h3>🛡 Moderation</h3>
      {job.status === 'pending' && !rejecting && (
        <div className="row gap">
          <button className="btn primary grow" disabled={busy} onClick={() => run(() => api.admin.approve(job.id), 'Approved & published')}>✅ Approve</button>
          <button className="btn grow danger-text" disabled={busy} onClick={() => setRejecting(true)}>❌ Reject</button>
        </div>
      )}
      {job.status === 'pending' && rejecting && (
        <div className="stack">
          {Object.entries(REJECT_REASONS).map(([k, label]) => (
            <label key={k} className="radio">
              <input type="radio" name="reason" checked={reasonKey === k} onChange={() => setReasonKey(k)} /> {label}
            </label>
          ))}
          <textarea className="input" rows={2} placeholder="Or write a custom note for the poster" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={300} />
          <div className="row gap">
            <button className="btn grow" onClick={() => setRejecting(false)}>Cancel</button>
            <button className="btn grow danger" disabled={busy || (!reasonKey && !custom.trim())}
              onClick={() => run(() => api.admin.reject(job.id, reasonKey, custom.trim()), 'Rejected — poster notified').then(() => setRejecting(false))}>
              Send rejection
            </button>
          </div>
        </div>
      )}
      {job.status === 'approved' && (
        <button className="btn block danger-text" disabled={busy} onClick={async () => {
          if (await confirmDialog('Take this job down?')) run(() => api.admin.close(job.id), 'Job taken down');
        }}>Take down</button>
      )}
      <button className="btn block danger-text" disabled={busy} onClick={async () => {
        if (await confirmDialog('Ban this poster? All their live jobs will be closed.')) run(() => api.admin.ban(job.owner_id, true), 'User banned');
      }}>Ban poster</button>
    </div>
  );
}

function ReportSheet({ jobId, onClose }: { jobId: number; onClose: () => void }) {
  const nav = useNav();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const presets = ['Scam or asks for payment', 'Fake or misleading', 'Offensive content', 'Already filled'];
  const submit = async () => {
    setBusy(true);
    try {
      await api.report(jobId, reason.trim());
      nav.toast('Thanks — our moderators will review it.');
      onClose();
    } catch (e) {
      nav.toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Report this job</h3>
        <div className="chips">
          {presets.map((p) => <button key={p} className={`pill ${reason === p ? 'on' : ''}`} onClick={() => setReason(p)}>{p}</button>)}
        </div>
        <textarea className="input" rows={3} placeholder="Tell us what’s wrong" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        <div className="row gap">
          <button className="btn grow" onClick={onClose}>Cancel</button>
          <button className="btn grow danger" disabled={busy || reason.trim().length < 5} onClick={submit}>Send report</button>
        </div>
      </div>
    </div>
  );
}
