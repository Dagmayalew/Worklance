import type { AppStatus, JobStatus, JobType, WorkMode } from './constants';

export interface User {
  id: number;
  username: string | null;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
  headline: string;
  bio: string;
  skills: string;
  portfolio: string;
  is_banned: number;
  created_at: number;
}

export type PublicProfile = Pick<User, 'id' | 'username' | 'first_name' | 'last_name' | 'photo_url' | 'headline' | 'bio' | 'skills' | 'portfolio'>;

export interface JobInput {
  title: string;
  company: string;
  description: string;
  category: string;
  job_type: JobType;
  work_mode: WorkMode;
  location: string;
  budget: string;
  skills: string;
}

export interface JobSummary {
  id: number;
  title: string;
  company: string;
  category: string;
  job_type: JobType;
  work_mode: WorkMode;
  location: string;
  budget: string;
  skills: string;
  status: JobStatus;
  created_at: number;
  published_at: number | null;
  snippet?: string;
  applicant_count?: number;
  new_count?: number;
  owner_name?: string;
  owner_username?: string | null;
  owner_id?: number;
}

export interface Job extends JobSummary, JobInput {
  owner_id: number;
  reject_reason: string | null;
  updated_at: number;
  expires_at: number | null;
  channel_message_id?: number | null;
}

export interface Application {
  id: number;
  job_id: number;
  applicant_id: number;
  cover_letter: string;
  rate: string;
  status: AppStatus;
  created_at: number;
  updated_at: number;
}

export interface JobDetail extends Job {
  owner_name: string;
  is_owner: boolean;
  saved: boolean;
  share_url: string;
  my_application: Application | null;
  applicant_count?: number;
}

export interface MyApplication extends Application {
  job_title: string;
  job_status: JobStatus;
  company: string;
}

export interface Applicant extends Application {
  applicant: PublicProfile;
}

export interface Report {
  id: number;
  job_id: number;
  reporter_id: number;
  reason: string;
  created_at: number;
  job_title: string;
  job_status: JobStatus;
}

export interface Me {
  user: User;
  is_admin: boolean;
  counts: { jobs: number; applications: number; saved: number; pending_review?: number };
}

export interface Page<T> {
  items: T[];
  next_offset: number | null;
}
