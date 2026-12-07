-- Telegram user id is the primary key: identity comes from Telegram, no passwords.
CREATE TABLE users (
  id          INTEGER PRIMARY KEY,
  username    TEXT,
  first_name  TEXT NOT NULL DEFAULT '',
  last_name   TEXT,
  photo_url   TEXT,
  headline    TEXT NOT NULL DEFAULT '',
  bio         TEXT NOT NULL DEFAULT '',
  skills      TEXT NOT NULL DEFAULT '',
  portfolio   TEXT NOT NULL DEFAULT '',
  is_banned   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE jobs (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id           INTEGER NOT NULL REFERENCES users(id),
  title              TEXT NOT NULL,
  company            TEXT NOT NULL DEFAULT '',
  description        TEXT NOT NULL,
  category           TEXT NOT NULL,
  job_type           TEXT NOT NULL,
  work_mode          TEXT NOT NULL,
  location           TEXT NOT NULL DEFAULT '',
  budget             TEXT NOT NULL DEFAULT '',
  skills             TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected | closed | expired
  reject_reason      TEXT,
  reviewed_by        INTEGER,
  reviewed_at        INTEGER,
  channel_message_id INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  published_at       INTEGER,
  expires_at         INTEGER
);
CREATE INDEX idx_jobs_status_pub ON jobs(status, published_at DESC);
CREATE INDEX idx_jobs_owner ON jobs(owner_id, created_at DESC);

CREATE TABLE applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id        INTEGER NOT NULL REFERENCES jobs(id),
  applicant_id  INTEGER NOT NULL REFERENCES users(id),
  cover_letter  TEXT NOT NULL,
  rate          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'submitted', -- submitted | shortlisted | rejected | hired | withdrawn
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (job_id, applicant_id)
);
CREATE INDEX idx_apps_applicant ON applications(applicant_id, created_at DESC);

CREATE TABLE saved_jobs (
  user_id    INTEGER NOT NULL,
  job_id     INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, job_id)
);

CREATE TABLE reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id      INTEGER NOT NULL,
  reporter_id INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open', -- open | dismissed | actioned
  created_at  INTEGER NOT NULL,
  UNIQUE (job_id, reporter_id)
);
CREATE INDEX idx_reports_status ON reports(status, created_at);

-- Moderation cards sent to admins, so every copy can be updated once someone acts.
CREATE TABLE review_messages (
  job_id     INTEGER NOT NULL,
  chat_id    INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  PRIMARY KEY (job_id, chat_id)
);
