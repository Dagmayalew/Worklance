import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useNav, useOnRefocus, type MySegment } from '../nav';
import { JobCard } from '../components/JobCard';
import { AppStatusBadge, Empty, ErrorBox, Segmented, Spinner } from '../components/ui';
import type { JobSummary, MyApplication } from '../../../shared/types';
import { timeAgo } from '../format';

export function MyHub({ segment: initial = 'posted' }: { segment?: MySegment }) {
  const nav = useNav();
  const [segment, setSegment] = useState<MySegment>(initial);
  const [jobs, setJobs] = useState<Array<JobSummary & { reject_reason?: string | null }> | null>(null);
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    const p = segment === 'applied'
      ? api.myApplications().then((r) => setApps(r.items))
      : (segment === 'posted' ? api.myJobs() : api.saved()).then((r) => setJobs(r.items));
    p.catch((e: Error) => setError(e.message));
  }, [segment]);

  useEffect(() => { setJobs(null); setApps(null); load(); }, [load]);
  useOnRefocus(load);

  const open = useCallback((id: number) => nav.push({ name: 'job', id }), [nav]);
  const data = segment === 'applied' ? apps : jobs;

  return (
    <div className="screen">
      <h1>My activity</h1>
      <Segmented value={segment} onChange={setSegment} options={[['posted', 'Posted'], ['applied', 'Applied'], ['saved', 'Saved']]} />
      {error ? <ErrorBox message={error} onRetry={load} /> : data === null ? <Spinner /> : !data.length ? (
        segment === 'posted' ? (
          <Empty icon="📢" title="No jobs posted yet">
            <button className="btn primary" onClick={() => nav.switchTab('post')}>Post your first job</button>
          </Empty>
        ) : segment === 'applied' ? (
          <Empty icon="📝" title="No applications yet">Browse jobs and apply in seconds.</Empty>
        ) : (
          <Empty icon="☆" title="Nothing saved">Tap ☆ Save on a job to keep it here.</Empty>
        )
      ) : segment === 'applied' ? (
        <div className="list">
          {apps!.map((a) => (
            <button key={a.id} className="card job-card" onClick={() => open(a.job_id)}>
              <div className="row between">
                <div className="job-title">{a.job_title}</div>
                <AppStatusBadge status={a.status} />
              </div>
              <div className="muted small">{[a.company, `applied ${timeAgo(a.created_at)}`].filter(Boolean).join(' · ')}</div>
              {a.job_status !== 'approved' && <div className="muted small">Job is no longer open</div>}
            </button>
          ))}
        </div>
      ) : (
        <div className="list">
          {jobs!.map((j) => (
            <JobCard key={j.id} job={j} onOpen={open} showStatus={segment === 'posted'} footer={segment === 'posted' && (
              <div className="row gap small">
                <span>👥 {j.applicant_count ?? 0} applicant{j.applicant_count === 1 ? '' : 's'}</span>
                {!!j.new_count && <span className="badge info">{j.new_count} new</span>}
                {j.status === 'rejected' && j.reject_reason && <span className="bad-text">· {j.reject_reason}</span>}
              </div>
            )} />
          ))}
        </div>
      )}
    </div>
  );
}
