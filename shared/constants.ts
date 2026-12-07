export const CATEGORIES = [
  'Development', 'Design', 'Writing & Translation', 'Marketing', 'Sales',
  'Customer Support', 'Finance & Accounting', 'Admin & Assistant', 'Education',
  'Engineering', 'Healthcare', 'Hospitality', 'Logistics & Driving', 'Other',
] as const;

export const JOB_TYPES = {
  freelance: 'Freelance',
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
} as const;

export const WORK_MODES = { remote: 'Remote', onsite: 'On-site', hybrid: 'Hybrid' } as const;

export const JOB_STATUS_LABEL = {
  pending: 'Under review',
  approved: 'Live',
  rejected: 'Needs changes',
  closed: 'Closed',
  expired: 'Expired',
} as const;

export const APP_STATUS_LABEL = {
  submitted: 'Submitted',
  shortlisted: 'Shortlisted',
  rejected: 'Not selected',
  hired: 'Hired',
  withdrawn: 'Withdrawn',
} as const;

export const REJECT_REASONS = {
  incomplete: 'Missing or unclear details (pay, location or responsibilities)',
  spam: 'Looks like spam or a scam',
  fees: 'Asks applicants to pay fees or deposits',
  rules: 'Breaks the posting rules',
  duplicate: 'Duplicate of an existing post',
} as const;

export const LIMITS = {
  jobTtlDays: 30,
  jobsPerDay: 5,
  maxPendingJobs: 3,
  applicationsPerDay: 30,
  pageSize: 20,
} as const;

export type JobType = keyof typeof JOB_TYPES;
export type WorkMode = keyof typeof WORK_MODES;
export type JobStatus = keyof typeof JOB_STATUS_LABEL;
export type AppStatus = keyof typeof APP_STATUS_LABEL;
export type RejectReason = keyof typeof REJECT_REASONS;
