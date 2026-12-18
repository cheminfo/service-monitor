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
  -- The range whose rule applied; NULL when none did.
  rangeId INTEGER,
  access TEXT NOT NULL CHECK (access IN ('allowed', 'blocked', 'limited')),
  -- Where the answer came from, as the service names it; '' when it does not.
  source TEXT NOT NULL,
  -- What the service kept about it, as JSON; NULL when nothing.
  detail TEXT,
  userAgent TEXT
) STRICT;

-- An address, a route or a source read the newest first.
CREATE INDEX requests_address ON requests (address, id);
CREATE INDEX requests_route ON requests (route, id);
CREATE INDEX requests_source ON requests (source, id);
-- The refusals, a few among many answers.
CREATE INDEX requests_refused ON requests (id) WHERE access != 'allowed';
-- The requests retention deletes.
CREATE INDEX requests_at ON requests (at);

-- The requests of each hour, so a chart of a year reads a few thousand rows
-- and never the requests themselves. Kept by the trigger below.
CREATE TABLE request_hours (
  -- The hour's start, in unix milliseconds, UTC.
  hour INTEGER NOT NULL,
  route TEXT NOT NULL,
  source TEXT NOT NULL,
  access TEXT NOT NULL,
  requests INTEGER NOT NULL,
  clientErrors INTEGER NOT NULL,
  serverErrors INTEGER NOT NULL,
  durationMs REAL NOT NULL,
  PRIMARY KEY (hour, route, source, access)
) STRICT, WITHOUT ROWID;

-- The requests of each address each day, for the busiest addresses and for
-- the statistics of a range, even one added after its requests arrived.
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

CREATE TRIGGER requests_counted AFTER INSERT ON requests
BEGIN
  INSERT INTO request_hours
    (hour, route, source, access, requests, clientErrors, serverErrors,
     durationMs)
  VALUES (
    NEW.at - NEW.at % 3600000, NEW.route, NEW.source, NEW.access, 1,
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

-- The ranges of addresses and their rules.
CREATE TABLE access_ranges (
  id INTEGER PRIMARY KEY,
  -- The network address and the bits of its prefix: 192.0.2.0/24.
  cidr TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  policy TEXT NOT NULL CHECK (policy IN ('allow', 'limit', 'block')),
  -- The limit of a `limit` range; NULL for the others.
  limitRequests INTEGER,
  limitWindowMs INTEGER,
  limitScope TEXT CHECK (limitScope IN ('address', 'range')),
  note TEXT NOT NULL,
  expiresAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  changedBy TEXT,
  CHECK (
    (policy = 'limit') =
    (limitRequests IS NOT NULL AND limitWindowMs IS NOT NULL
     AND limitScope IS NOT NULL)
  )
) STRICT;

-- The rule for an address no range names: one row, id 1.
CREATE TABLE access_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL CHECK (mode IN ('open', 'listed')),
  defaultLimitRequests INTEGER,
  defaultLimitWindowMs INTEGER,
  updatedAt INTEGER,
  changedBy TEXT
) STRICT;

INSERT INTO access_settings (id, mode) VALUES (1, 'open');
