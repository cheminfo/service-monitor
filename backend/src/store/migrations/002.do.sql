-- What the service answered each day and each month, kept for good: the
-- requests themselves are deleted after a few months. Written with every
-- batch of requests, in the same transaction.
CREATE TABLE usage_counts (
  period TEXT NOT NULL CHECK (period IN ('day', 'month')),
  -- The start of the day or of the month, in unix milliseconds, UTC.
  start INTEGER NOT NULL,
  -- What is counted: `total` with the key '' for the period as a whole. A day
  -- has its total alone.
  dimension TEXT NOT NULL CHECK (dimension IN ('total', 'hour', 'route',
    'status', 'source', 'address', 'agent', 'referrer')),
  key TEXT NOT NULL,
  requests INTEGER NOT NULL,
  refused INTEGER NOT NULL,
  clientErrors INTEGER NOT NULL,
  serverErrors INTEGER NOT NULL,
  -- The requests whose time is known, and that time summed: the access log,
  -- which a new file is filled from, does not give it.
  timed INTEGER NOT NULL,
  durationMs REAL NOT NULL,
  bytes INTEGER NOT NULL,
  -- The different addresses and their visits; 0 but for the `total`.
  addresses INTEGER NOT NULL,
  visits INTEGER NOT NULL,
  lastAt INTEGER NOT NULL,
  PRIMARY KEY (period, start, dimension, key)
) STRICT, WITHOUT ROWID;

-- When each address of the current month last sent a request: whether its next
-- one starts a visit, and whether it is new to the day or to the month.
CREATE TABLE usage_visitors (
  address TEXT PRIMARY KEY,
  lastAt INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- The same, while the requests of the access log are read again.
CREATE TABLE restored_visitors (
  address TEXT PRIMARY KEY,
  lastAt INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- How far the access log has been read to fill a new file: one row, id 1.
CREATE TABLE request_restore (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- The requests before this instant are read from the log, the others were
  -- recorded; NULL before the first reading.
  until INTEGER,
  -- The day of the log being read, `2026-12-24`, and the lines of it read.
  day TEXT NOT NULL,
  lines INTEGER NOT NULL,
  -- The id of the next request restored, below every request recorded.
  nextId INTEGER,
  finishedAt INTEGER
) STRICT;

INSERT INTO request_restore (id, day, lines) VALUES (1, '', 0);

-- The requests already kept, counted once.
CREATE TEMP TABLE usage_seen AS
SELECT
  at - at % 86400000 AS day,
  unixepoch(at / 1000, 'unixepoch', 'start of month') * 1000 AS month,
  strftime('%H', at / 1000, 'unixepoch') AS hour,
  iif(part = '', route, route || ' ' || part) AS place,
  CAST(status AS TEXT) AS status, source, access, address,
  coalesce(userAgent, '') AS agent,
  access != 'allowed' AS refused,
  status >= 400 AND status < 500 AS clientError,
  status >= 500 AS serverError,
  durationMs, at,
  coalesce(at - lag(at) OVER (PARTITION BY address ORDER BY at, id) > 1800000,
    1) AS isVisit
FROM requests;

INSERT INTO usage_counts
SELECT 'day', day, 'total', '', count(*), sum(refused), sum(clientError),
  sum(serverError), sum(durationMs > 0), sum(durationMs), 0, count(DISTINCT address), sum(isVisit),
  max(at)
FROM usage_seen GROUP BY day;

INSERT INTO usage_counts
SELECT 'month', month, 'total', '', count(*), sum(refused), sum(clientError),
  sum(serverError), sum(durationMs > 0), sum(durationMs), 0, count(DISTINCT address), sum(isVisit),
  max(at)
FROM usage_seen GROUP BY month;

INSERT INTO usage_counts
SELECT 'month', month, dimension, key, count(*), sum(refused),
  sum(clientError), sum(serverError), sum(durationMs > 0), sum(durationMs), 0, 0, 0, max(at)
FROM (
  SELECT *, 'hour' AS dimension, hour AS key FROM usage_seen
  UNION ALL SELECT *, 'route', place FROM usage_seen
  UNION ALL SELECT *, 'status', status FROM usage_seen
  UNION ALL SELECT *, 'source', source FROM usage_seen
    WHERE access = 'allowed'
  UNION ALL SELECT *, 'address', address FROM usage_seen
  UNION ALL SELECT *, 'agent', agent FROM usage_seen
)
GROUP BY month, dimension, key;

INSERT INTO usage_visitors
SELECT address, max(at) FROM usage_seen GROUP BY address;

DROP TABLE usage_seen;
