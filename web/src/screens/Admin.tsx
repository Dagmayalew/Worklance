import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useNav, useOnRefocus } from '../nav';
import { JobCard } from '../components/JobCard';
import { Empty, ErrorBox, Segmented, Spinner } from '../components/ui';
import type { JobSummary, Report } from '../../../shared/types';
import { timeAgo } from '../format';
import { haptic } from '../tg';

type Seg = 'queue' | 'reports' | 'stats';
const STAT_LABELS: Record<string, string> = {
  users: 'Users', users_7d: 'New users (7d)', live_jobs: 'Live jobs', pending_jobs: 'Pending review', jobs_7d: 'Jobs posted (7d)',
  applications: 'Applications', applications_7d: 'Applications (7d)', hires: 'Hires', open_reports: 'Open reports',
};

export function Admin() {
  const nav = useNav();
  const [seg, setSeg] = useState<Seg>('queue');
  const [queue, setQueue] = useState<JobSummary[] | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    const p = seg === 'queue' ? api.admin.queue().then((r) => setQueue(r.items))
      : seg === 'reports' ? api.admin.reports().then((r) => setReports(r.items))
      : api.admin.stats().then(setStats);
    p.catch((e: Error) => setError(e.message));
  }, [seg]);
  useEffect(load, [load]);
  useOnRefocus(() => { load(); nav.refreshMe(); });

  const open = useCallback((id: number) => nav.push({ name: 'job', id }), [nav]);

  const quickApprove = async (id: number) => {
    try {
      await api.admin.approve(id);
      haptic.success();
      setQueue((q) => q && q.filter((j) => j.id !== id));
      nav.refreshMe();
    } catch (e) {
      nav.toast((e as Error).message, 'error');
    }
  };

  const resolve = async (r: Report, action: 'dismiss' | 'close_job') => {
    try {
      await api.admin.resolveReport(r.id, action);
      setReports((list) => list && list.filter((x) => (action === 'close_job' ? x.job_id !== r.job_id : x.id !== r.id)));
      nav.toast(action === 'dismiss' ? 'Dismissed' : 'Job closed');
    } catch (e) {
      nav.toast((e as Error).message, 'error');
    }
  };

  return (
    <div className="screen">
      <h1>🛡 Moderation</h1>
      <Segmented value={seg} onChange={setSeg} options={[['queue', `Queue${queue ? ` (${queue.length})` : ''}`], ['reports', 'Reports'], ['stats', 'Stats']]} />
      {error && <ErrorBox message={error} onRetry={load} />}

      {seg === 'queue' && !error && (queue === null ? <Spinner /> : !queue.length ? <Empty icon="🎉" title="All caught up">No jobs waiting for review.</Empty> : (
        <div className="list">
          {queue.map((j) => (
            <JobCard key={j.id} job={j} onOpen={open} footer={
              <div className="row between small" onClick={(e) => e.stopPropagation()}>
                <span className="muted">by {j.owner_name}{j.owner_username ? ` @${j.owner_username}` : ''} · {timeAgo(j.created_at)}</span>
                <span className="btn small primary" role="button" onClick={() => quickApprove(j.id)}>Approve</span>
              </div>
            } />
          ))}
          <p className="muted small center">Tap a job to read it in full or reject with a reason.</p>
        </div>
      ))}

      {seg === 'reports' && !error && (reports === null ? <Spinner /> : !reports.length ? <Empty icon="✅" title="No open reports" /> : (
        <div className="list">
          {reports.map((r) => (
            <div key={r.id} className="card">
              <button className="plain left strong" onClick={() => open(r.job_id)}>{r.job_title} ›</button>
              <p className="prewrap">{r.reason}</p>
              <div className="muted small">{timeAgo(r.created_at)} · job is {r.job_status}</div>
              <div className="row gap actions">
                <button className="btn small" onClick={() => resolve(r, 'dismiss')}>Dismiss</button>
                {r.job_status !== 'closed' && <button className="btn small danger" onClick={() => resolve(r, 'close_job')}>Close job</button>}
              </div>
            </div>
          ))}
        </div>
      ))}

      {seg === 'stats' && !error && (stats === null ? <Spinner /> : (
        <div className="stat-grid">
          {Object.entries(STAT_LABELS).map(([k, label]) => (
            <div key={k} className="card stat"><b>{stats[k] ?? 0}</b><span className="muted small">{label}</span></div>
          ))}
        </div>
      ))}
    </div>
  );
}
