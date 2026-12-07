import type { ReactNode } from 'react';
import { APP_STATUS_LABEL, JOB_STATUS_LABEL, type AppStatus, type JobStatus } from '../../../shared/constants';

export const Spinner = () => <div className="spinner" aria-label="Loading" />;

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty">
      <div className="empty-icon">⚠️</div>
      <div className="muted">{message}</div>
      {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

const JOB_TONE: Record<JobStatus, string> = { pending: 'warn', approved: 'ok', rejected: 'bad', closed: 'neutral', expired: 'neutral' };
const APP_TONE: Record<AppStatus, string> = { submitted: 'info', shortlisted: 'warn', rejected: 'neutral', hired: 'ok', withdrawn: 'neutral' };

export const JobStatusBadge = ({ status }: { status: JobStatus }) => (
  <span className={`badge ${JOB_TONE[status]}`}>{JOB_STATUS_LABEL[status]}</span>
);
export const AppStatusBadge = ({ status }: { status: AppStatus }) => (
  <span className={`badge ${APP_TONE[status]}`}>{APP_STATUS_LABEL[status]}</span>
);

export function Chips({ items, max }: { items: string[]; max?: number }) {
  const shown = max ? items.slice(0, max) : items;
  if (!shown.length) return null;
  return (
    <div className="chips">
      {shown.map((s) => <span key={s} className="chip">{s}</span>)}
      {max && items.length > max && <span className="chip muted">+{items.length - max}</span>}
    </div>
  );
}

export function Field({ label, hint, counter, children }: { label: string; hint?: string; counter?: [number, number]; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {counter && <span className={`counter ${counter[0] > counter[1] ? 'over' : ''}`}>{counter[0]}/{counter[1]}</span>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, label]) => (
        <button key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function Avatar({ name, url, size = 40 }: { name: string; url?: string | null; size?: number }) {
  return url
    ? <img className="avatar" src={url} alt="" width={size} height={size} />
    : <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>{name.slice(0, 1).toUpperCase()}</div>;
}
