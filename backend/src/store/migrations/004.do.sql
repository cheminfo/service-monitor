-- The rule that decided on a request, of any kind, and why it was refused.
ALTER TABLE requests RENAME COLUMN rangeId TO ruleId;
ALTER TABLE requests ADD COLUMN refusal TEXT;

-- A rule's requests read the newest first.
CREATE INDEX requests_rule ON requests (ruleId, id) WHERE ruleId IS NOT NULL;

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

INSERT INTO request_rule_days
  (day, ruleId, address, source, access, requests, clientErrors, serverErrors,
   durationMs, lastAt)
SELECT at - at % 86400000, ruleId, address, source, access, count(*),
  sum(status >= 400 AND status < 500), sum(status >= 500), sum(durationMs),
  max(at)
FROM requests WHERE ruleId IS NOT NULL
GROUP BY 1, 2, 3, 4, 5;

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

-- The refusals kept before they had a reason.
INSERT INTO request_refusals
  (hour, address, refusal, requests, firstAt, lastAt)
SELECT at - at % 3600000, address,
  iif(access = 'limited', 'limit', 'blocked'), count(*), min(at), max(at)
FROM requests WHERE access != 'allowed'
GROUP BY 1, 2, 3;

-- The rules: whose requests each names, and what it allows on each route. An
-- id is never given twice: the requests and the usage name a rule by it.
CREATE TABLE access_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('everyone', 'addresses', 'token')),
  label TEXT NOT NULL,
  -- JSON, ["192.0.2.0/24", "lab.example.org"]: '[]' for any address.
  addresses TEXT NOT NULL,
  -- JSON, [{ route, policy, limits: [{ requests, windowMs }] }]: a null route
  -- is every one the others do not name.
  routes TEXT NOT NULL,
  -- Whose requests a limit counts together: each address, or all of them.
  limitScope TEXT NOT NULL CHECK (limitScope IN ('address', 'rule')),
  -- The token's SHA-256, in hexadecimal, and its last characters: the token
  -- itself is never kept.
  hash TEXT UNIQUE,
  hint TEXT,
  note TEXT NOT NULL,
  expiresAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER,
  changedBy TEXT,
  CHECK ((kind = 'token') = (hash IS NOT NULL AND hint IS NOT NULL)),
  CHECK (kind != 'everyone' OR (addresses = '[]' AND expiresAt IS NULL)),
  CHECK (kind != 'addresses' OR addresses != '[]')
) STRICT;

CREATE UNIQUE INDEX access_rules_everyone ON access_rules (kind)
  WHERE kind = 'everyone';

INSERT INTO access_rules
  (id, kind, label, addresses, routes, limitScope, note, expiresAt, createdAt,
   updatedAt, changedBy)
SELECT id, 'addresses', label, json_array(cidr),
  json_array(json_object('route', NULL, 'policy', policy, 'limits',
    iif(limitRequests IS NULL, json('[]'), json_array(
      json_object('requests', limitRequests, 'windowMs', limitWindowMs))))),
  iif(limitScope = 'range', 'rule', 'address'), note, expiresAt, createdAt,
  updatedAt, changedBy
FROM access_ranges;

-- Everyone else, as the settings held them.
INSERT INTO access_rules
  (kind, label, addresses, routes, limitScope, note, createdAt, updatedAt,
   changedBy)
SELECT 'everyone', 'Everyone', '[]',
  json_array(json_object('route', NULL,
    'policy', iif(mode = 'listed', 'block',
      iif(defaultLimitRequests IS NULL, 'allow', 'limit')),
    'limits', iif(mode = 'listed' OR defaultLimitRequests IS NULL, json('[]'),
      json_array(json_object(
        'requests', defaultLimitRequests, 'windowMs', defaultLimitWindowMs))))),
  'address', '', coalesce(updatedAt, 0), updatedAt, changedBy
FROM access_settings;

-- What is said to a refused client: one row, id 1.
CREATE TABLE access_settings_next (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- NULL for what the service says by default.
  refusalMessage TEXT,
  defaultRefusalMessage TEXT NOT NULL,
  updatedAt INTEGER,
  changedBy TEXT,
  -- When the rules the service starts with were written; NULL before.
  seededAt INTEGER
) STRICT;

INSERT INTO access_settings_next (id, defaultRefusalMessage) VALUES (1, '');

DROP TABLE access_ranges;
DROP TABLE access_settings;
ALTER TABLE access_settings_next RENAME TO access_settings;

-- The routes guarded, declared as the server starts.
CREATE TABLE access_routes (
  route TEXT PRIMARY KEY
) STRICT, WITHOUT ROWID;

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
