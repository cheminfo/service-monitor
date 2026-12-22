-- What every process of the service logged. `id` grows with every line,
-- whichever process wrote it, so it orders the lines and pages through them.
CREATE TABLE logs (
  id INTEGER PRIMARY KEY,
  -- When it was written, in unix milliseconds.
  at INTEGER NOT NULL,
  -- pino's number for the level: 10 trace, 20 debug … 60 fatal.
  level INTEGER NOT NULL,
  -- The logger's name: what part of the service wrote it.
  topic TEXT NOT NULL,
  -- What the process is (`server`, `import`), and which one it was.
  role TEXT NOT NULL,
  pid INTEGER NOT NULL,
  hostname TEXT NOT NULL,
  message TEXT NOT NULL,
  -- The other fields of the line, as JSON; NULL when it carried none.
  meta TEXT
) STRICT;

-- A topic read the newest first, and the routine lines retention deletes.
CREATE INDEX logs_topic ON logs (topic, id);
CREATE INDEX logs_level ON logs (level, id);

-- The warnings and the errors, the newest first: a handful among millions of
-- request lines, read without walking past those.
CREATE INDEX logs_problems ON logs (id) WHERE level >= 40;
CREATE INDEX logs_errors ON logs (id) WHERE level >= 50;

-- Every topic and role that has logged, so the filters list them without
-- reading the lines.
CREATE TABLE log_topics (
  name TEXT PRIMARY KEY,
  lastAt INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE log_roles (
  name TEXT PRIMARY KEY,
  lastAt INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- What each running process last wrote about itself. A process removes its
-- row when it stops; one that died is told apart by the age of its row.
CREATE TABLE processes (
  hostname TEXT NOT NULL,
  pid INTEGER NOT NULL,
  role TEXT NOT NULL,
  startedAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  intervalMs INTEGER NOT NULL,
  rss INTEGER NOT NULL,
  heapUsed INTEGER NOT NULL,
  heapTotal INTEGER NOT NULL,
  cpuPercent REAL NOT NULL,
  eventLoopDelayMs REAL NOT NULL,
  -- What it says it is doing, as a JSON object.
  activity TEXT NOT NULL,
  PRIMARY KEY (hostname, pid)
) STRICT, WITHOUT ROWID;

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

-- Every request the service answered on the routes it records. `id` grows
-- with every request, whichever process answered it, so it orders them and
-- pages through them.
CREATE TABLE requests (
  id INTEGER PRIMARY KEY,
  -- When it arrived, in unix milliseconds.
  at INTEGER NOT NULL,
  durationMs REAL NOT NULL,
  method TEXT NOT NULL,
  -- The route as declared (`/v1/items/:id`), and the path asked for.
  route TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  address TEXT NOT NULL,
  -- The rule that decided on it, of any kind; NULL when none did.
  ruleId INTEGER,
  access TEXT NOT NULL CHECK (access IN ('allowed', 'blocked', 'limited')),
  -- Where the answer came from, as the service names it; '' when it does not.
  source TEXT NOT NULL,
  -- What the service kept about it, as JSON; NULL when nothing.
  detail TEXT,
  userAgent TEXT,
  -- Why it was refused; NULL when it was not.
  refusal TEXT,
  -- The part of the route it asked for, such as an algorithm; '' for the route
  -- itself.
  part TEXT NOT NULL DEFAULT ''
) STRICT;

-- An address, a route or a source read the newest first.
CREATE INDEX requests_address ON requests (address, id);
CREATE INDEX requests_route ON requests (route, id);
CREATE INDEX requests_source ON requests (source, id);

-- The refusals, a few among many answers.
CREATE INDEX requests_refused ON requests (id) WHERE access != 'allowed';

-- The requests retention deletes.
CREATE INDEX requests_at ON requests (at);

-- A rule's requests read the newest first.
CREATE INDEX requests_rule ON requests (ruleId, id) WHERE ruleId IS NOT NULL;

-- The requests of each hour, so a chart of a year reads a few thousand rows
-- and never the requests themselves. Kept by the trigger below.
CREATE TABLE request_hours (
  -- The hour's start, in unix milliseconds, UTC.
  hour INTEGER NOT NULL,
  route TEXT NOT NULL,
  part TEXT NOT NULL,
  source TEXT NOT NULL,
  access TEXT NOT NULL,
  requests INTEGER NOT NULL,
  clientErrors INTEGER NOT NULL,
  serverErrors INTEGER NOT NULL,
  durationMs REAL NOT NULL,
  PRIMARY KEY (hour, route, part, source, access)
) STRICT, WITHOUT ROWID;

-- The requests of each address each day, for the busiest addresses and for
-- the statistics of a rule, even one added after its requests arrived.
CREATE TABLE request_address_days (
  -- The day's start, in unix milliseconds, UTC.
  day INTEGER NOT NULL,
  address TEXT NOT NULL,
  source TEXT NOT NULL,
  access TEXT NOT NULL,
  requests INTEGER NOT NULL,
  clientErrors INTEGER NOT NULL,
  serverErrors INTEGER NOT NULL,
  durationMs REAL NOT NULL,
  lastAt INTEGER NOT NULL,
  PRIMARY KEY (day, address, source, access)
) STRICT, WITHOUT ROWID;

-- What one address sent, for the page that tells it.
CREATE INDEX request_address_days_address
  ON request_address_days (address, day);

CREATE TRIGGER requests_counted AFTER INSERT ON requests
BEGIN
  INSERT INTO request_hours
    (hour, route, part, source, access, requests, clientErrors, serverErrors,
     durationMs)
  VALUES (
    NEW.at - NEW.at % 3600000, NEW.route, NEW.part, NEW.source, NEW.access, 1,
    NEW.status >= 400 AND NEW.status < 500, NEW.status >= 500, NEW.durationMs
  )
  ON CONFLICT DO UPDATE SET
    requests = requests + 1,
    clientErrors = clientErrors + excluded.clientErrors,
    serverErrors = serverErrors + excluded.serverErrors,
    durationMs = durationMs + excluded.durationMs;

  INSERT INTO request_address_days
    (day, address, source, access, requests, clientErrors, serverErrors,
     durationMs, lastAt)
  VALUES (
    NEW.at - NEW.at % 86400000, NEW.address, NEW.source, NEW.access, 1,
    NEW.status >= 400 AND NEW.status < 500, NEW.status >= 500, NEW.durationMs,
    NEW.at
  )
  ON CONFLICT DO UPDATE SET
    requests = requests + 1,
    clientErrors = clientErrors + excluded.clientErrors,
    serverErrors = serverErrors + excluded.serverErrors,
    durationMs = durationMs + excluded.durationMs,
    lastAt = max(lastAt, excluded.lastAt);
END;

-- The requests each rule decided each day, by the address that sent them, so
-- a token passed around shows.
CREATE TABLE request_rule_days (
  -- The day's start, in unix milliseconds, UTC.
  day INTEGER NOT NULL,
  ruleId INTEGER NOT NULL,
  address TEXT NOT NULL,
  source TEXT NOT NULL,
  access TEXT NOT NULL,
  requests INTEGER NOT NULL,
  clientErrors INTEGER NOT NULL,
  serverErrors INTEGER NOT NULL,
  durationMs REAL NOT NULL,
  lastAt INTEGER NOT NULL,
  PRIMARY KEY (day, ruleId, address, source, access)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER requests_rule_counted AFTER INSERT ON requests
WHEN NEW.ruleId IS NOT NULL
BEGIN
  INSERT INTO request_rule_days
    (day, ruleId, address, source, access, requests, clientErrors,
     serverErrors, durationMs, lastAt)
  VALUES (
    NEW.at - NEW.at % 86400000, NEW.ruleId, NEW.address, NEW.source,
    NEW.access, 1, NEW.status >= 400 AND NEW.status < 500, NEW.status >= 500,
    NEW.durationMs, NEW.at
  )
  ON CONFLICT DO UPDATE SET
    requests = requests + 1,
    clientErrors = clientErrors + excluded.clientErrors,
    serverErrors = serverErrors + excluded.serverErrors,
    durationMs = durationMs + excluded.durationMs,
    lastAt = max(lastAt, excluded.lastAt);
END;

-- The requests of each address refused each hour, by reason.
CREATE TABLE request_refusals (
  -- The hour's start, in unix milliseconds, UTC.
  hour INTEGER NOT NULL,
  address TEXT NOT NULL,
  refusal TEXT NOT NULL,
  requests INTEGER NOT NULL,
  firstAt INTEGER NOT NULL,
  lastAt INTEGER NOT NULL,
  PRIMARY KEY (hour, address, refusal)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER requests_refusal_counted AFTER INSERT ON requests
WHEN NEW.access != 'allowed'
BEGIN
  INSERT INTO request_refusals
    (hour, address, refusal, requests, firstAt, lastAt)
  VALUES (
    NEW.at - NEW.at % 3600000, NEW.address,
    coalesce(NEW.refusal, iif(NEW.access = 'limited', 'limit', 'blocked')),
    1, NEW.at, NEW.at
  )
  ON CONFLICT DO UPDATE SET
    requests = requests + 1,
    firstAt = min(firstAt, excluded.firstAt),
    lastAt = max(lastAt, excluded.lastAt);
END;

-- What is said to a refused client: one row, id 1.
CREATE TABLE access_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- NULL for what the service says by default.
  refusalMessage TEXT,
  defaultRefusalMessage TEXT NOT NULL,
  updatedAt INTEGER,
  changedBy TEXT,
  -- When the rules the service starts with were written; NULL before.
  seededAt INTEGER,
  -- What the parts are, such as `algorithm`; '' when no route has any.
  partName TEXT NOT NULL DEFAULT ''
) STRICT;

INSERT INTO access_settings (id, defaultRefusalMessage) VALUES (1, '');

-- The host names the rules hold, and the addresses they last stood for.
CREATE TABLE access_hosts (
  host TEXT PRIMARY KEY,
  -- JSON, the addresses.
  addresses TEXT NOT NULL,
  checkedAt INTEGER NOT NULL,
  error TEXT
) STRICT, WITHOUT ROWID;

-- The requests each caller was served in the window running for each length
-- of limit, so a daily limit outlives a restart.
CREATE TABLE access_usage (
  -- Whose requests count together, and the route: `rule:3 /v1/items`,
  -- `address:192.0.2.7 /v1/items`.
  caller TEXT NOT NULL,
  windowMs INTEGER NOT NULL,
  startedAt INTEGER NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (caller, windowMs)
) STRICT, WITHOUT ROWID;

-- The routes guarded, and their parts, as the server declares them.
CREATE TABLE access_routes (
  route TEXT NOT NULL,
  -- '' for the route itself.
  part TEXT NOT NULL,
  PRIMARY KEY (route, part)
) STRICT, WITHOUT ROWID;

-- The rules: whose requests each names, and what it allows. An id is never
-- given twice: the requests and the usage name a rule by it.
--
-- A rule has a line for every route, and one for each route or part of a
-- route that differs. A line takes from the one above what it leaves null:
-- its policy, with the limits, and whether it needs a token. A token belongs
-- to a rule: it is judged by its rule's lines, and also served on those that
-- need a token.
CREATE TABLE access_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('everyone', 'addresses', 'token')),
  label TEXT NOT NULL,
  -- The rule of a token; NULL for the other rules.
  parentId INTEGER REFERENCES access_rules (id) ON DELETE CASCADE,
  -- JSON, ["192.0.2.0/24", "lab.example.org"]: '[]' for any address, and for a
  -- token, which takes its rule's.
  addresses TEXT NOT NULL,
  -- JSON, [{ route, part, policy, limits, needsToken }]: '[]' for a token,
  -- which is judged by its rule's.
  routes TEXT NOT NULL,
  limitScope TEXT NOT NULL CHECK (limitScope IN ('address', 'rule')),
  hash TEXT UNIQUE,
  hint TEXT,
  -- The token itself, so an operator copies it again; NULL for the other
  -- rules.
  token TEXT,
  note TEXT NOT NULL,
  -- 1 while the rule is skipped, as if it were removed.
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  expiresAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER,
  changedBy TEXT,
  CHECK ((kind = 'token') = (hash IS NOT NULL AND hint IS NOT NULL)),
  CHECK ((kind = 'token') = (parentId IS NOT NULL)),
  CHECK (kind != 'token' OR (addresses = '[]' AND routes = '[]')),
  CHECK (kind != 'everyone'
    OR (addresses = '[]' AND expiresAt IS NULL AND disabled = 0)),
  CHECK (kind != 'addresses' OR addresses != '[]')
) STRICT;

CREATE UNIQUE INDEX access_rules_everyone ON access_rules (kind)
  WHERE kind = 'everyone';

-- Everyone's rule, which serves every route until the host says otherwise.
INSERT INTO access_rules (kind, label, addresses, routes, limitScope, note,
  createdAt)
VALUES ('everyone', 'Everyone', '[]',
  '[{"route":null,"part":null,"policy":"allow","limits":[],"needsToken":false}]',
  'address', '', 0);
