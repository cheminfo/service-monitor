-- The jobs the processes of the service run in the background, each declared
-- by the process that runs it every time that process starts.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  -- The process that runs it.
  role TEXT NOT NULL,
  -- The order its process declared it in, which the page keeps.
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  what TEXT NOT NULL,
  -- When it runs by itself, as JSON; NULL when only on request or at start.
  schedule TEXT,
  atStart INTEGER NOT NULL,
  startable INTEGER NOT NULL,
  -- What is asked before an operator starts it; NULL when it starts at once.
  confirm TEXT,
  declaredAt INTEGER NOT NULL,
  -- When its process starts it next by itself, in unix milliseconds.
  nextAt INTEGER,
  -- When an operator asked for it, until its process takes the request.
  requestedAt INTEGER,
  requestedBy TEXT
) STRICT, WITHOUT ROWID;

-- Every run of a job: what started it, when, and how it went.
CREATE TABLE job_runs (
  id INTEGER PRIMARY KEY,
  job TEXT NOT NULL,
  trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'request', 'start')),
  requestedBy TEXT,
  hostname TEXT NOT NULL,
  pid INTEGER NOT NULL,
  startedAt INTEGER NOT NULL,
  finishedAt INTEGER,
  status TEXT NOT NULL
    CHECK (status IN ('running', 'succeeded', 'failed', 'interrupted')),
  -- One line: what it did, or why it failed; while it runs, its progress.
  summary TEXT
) STRICT;

-- A job's runs, the newest first.
CREATE INDEX job_runs_job ON job_runs (job, id);
