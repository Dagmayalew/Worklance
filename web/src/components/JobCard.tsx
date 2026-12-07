import { memo, type ReactNode } from 'react';
import { JOB_TYPES, WORK_MODES } from '../../../shared/constants';
import type { JobSummary } from '../../../shared/types';
import { splitSkills, timeAgo } from '../format';
import { Chips, JobStatusBadge } from './ui';

interface Props {
  job: JobSummary;
  onOpen: (id: number) => void;
  showStatus?: boolean;
  footer?: ReactNode;
}

/** Memoized: list re-renders (search typing, load more) skip unchanged cards. `onOpen` must be stable. */
export const JobCard = memo(function JobCard({ job, onOpen, showStatus, footer }: Props) {
  const where = [WORK_MODES[job.work_mode], job.location].filter(Boolean).join(' · ');
  return (
    <button className="card job-card" onClick={() => onOpen(job.id)}>
      <div className="row between">
        <div className="job-title">{job.title}</div>
        {showStatus ? <JobStatusBadge status={job.status} /> : <span className="muted small nowrap">{timeAgo(job.published_at ?? job.created_at)}</span>}
      </div>
      <div className="muted small">{[job.company, where].filter(Boolean).join(' · ')}</div>
      <div className="row gap wrap meta">
        <span className="tag">{JOB_TYPES[job.job_type]}</span>
        {job.budget && <span className="tag money">💰 {job.budget}</span>}
        <span className="tag">{job.category}</span>
      </div>
      {job.snippet && !showStatus && <div className="snippet">{job.snippet}</div>}
      <Chips items={splitSkills(job.skills)} max={4} />
      {footer}
    </button>
  );
});
