import { tg } from './tg';
import type { Applicant, Application, Job, JobDetail, JobInput, JobSummary, Me, MyApplication, Page, Report, User } from '../../shared/types';

const devUser = new URLSearchParams(location.search).get('dev');

function authHeader(): string | null {
  if (tg?.initData) return `tma ${tg.initData}`;
  if (devUser) return `dev ${devUser}`;
  return null;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const auth = authHeader();
  if (auth) headers.Authorization = auth;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
};

export interface JobFilters { q?: string; category?: string; type?: string; mode?: string }

export const api = {
  me: () => request<Me>('GET', '/me'),
  updateProfile: (p: Pick<User, 'headline' | 'bio' | 'skills' | 'portfolio'>) => request<{ user: User }>('PUT', '/me', p),

  jobs: (f: JobFilters, offset = 0) => request<Page<JobSummary>>('GET', `/jobs${qs({ ...f, offset: offset || undefined })}`),
  job: (id: number) => request<JobDetail>('GET', `/jobs/${id}`),
  createJob: (j: JobInput) => request<Job>('POST', '/jobs', j),
  updateJob: (id: number, j: JobInput) => request<Job>('PUT', `/jobs/${id}`, j),
  closeJob: (id: number) => request<Job>('POST', `/jobs/${id}/close`),
  myJobs: () => request<Page<JobSummary & { reject_reason: string | null }>>('GET', '/my/jobs'),

  apply: (id: number, cover_letter: string, rate: string) => request<Application>('POST', `/jobs/${id}/apply`, { cover_letter, rate }),
  applicants: (jobId: number) => request<Page<Applicant>>('GET', `/jobs/${jobId}/applications`),
  setApplicationStatus: (id: number, status: string) => request<Application>('POST', `/applications/${id}/status`, { status }),
  requestContact: (id: number) => request<{ ok: true }>('POST', `/applications/${id}/contact`),
  withdraw: (id: number) => request<Application>('POST', `/applications/${id}/withdraw`),
  myApplications: () => request<Page<MyApplication>>('GET', '/my/applications'),

  save: (id: number, saved: boolean) => request<{ saved: boolean }>(saved ? 'POST' : 'DELETE', `/jobs/${id}/save`),
  saved: () => request<Page<JobSummary>>('GET', '/my/saved'),
  report: (id: number, reason: string) => request<{ ok: true }>('POST', `/jobs/${id}/report`, { reason }),

  admin: {
    queue: () => request<Page<JobSummary>>('GET', '/admin/queue'),
    approve: (id: number) => request<Job>('POST', `/admin/jobs/${id}/approve`),
    reject: (id: number, reason_key: string, reason: string) => request<Job>('POST', `/admin/jobs/${id}/reject`, { reason_key, reason }),
    close: (id: number) => request<Job>('POST', `/admin/jobs/${id}/close`),
    reports: () => request<Page<Report>>('GET', '/admin/reports'),
    resolveReport: (id: number, action: 'dismiss' | 'close_job') => request<{ ok: true }>('POST', `/admin/reports/${id}/resolve`, { action }),
    ban: (userId: number, banned: boolean) => request<{ ok: true }>('POST', `/admin/users/${userId}/ban`, { banned }),
    stats: () => request<Record<string, number>>('GET', '/admin/stats'),
  },
};

export const hasAuth = () => authHeader() !== null;
