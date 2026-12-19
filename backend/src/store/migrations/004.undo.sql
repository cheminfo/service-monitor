DROP TABLE access_usage;
DROP TABLE access_hosts;
DROP TABLE access_routes;

CREATE TABLE access_settings_previous (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL CHECK (mode IN ('open', 'listed')),
  defaultLimitRequests INTEGER,
  defaultLimitWindowMs INTEGER,
  updatedAt INTEGER,
  changedBy TEXT
) STRICT;

INSERT INTO access_settings_previous
SELECT 1, iif(routes ->> '$[0].policy' = 'block', 'listed', 'open'),
  routes ->> '$[0].limits[0].requests', routes ->> '$[0].limits[0].windowMs',
  updatedAt, changedBy
FROM access_rules WHERE kind = 'everyone';

DROP TABLE access_settings;
ALTER TABLE access_settings_previous RENAME TO access_settings;

CREATE TABLE access_ranges (
  id INTEGER PRIMARY KEY,
  cidr TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  policy TEXT NOT NULL CHECK (policy IN ('allow', 'limit', 'block')),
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

-- The first range and the first route of each rule: all a range then held.
INSERT INTO access_ranges
SELECT id, addresses ->> '$[0]', label, routes ->> '$[0].policy',
  routes ->> '$[0].limits[0].requests', routes ->> '$[0].limits[0].windowMs',
  iif(routes ->> '$[0].policy' = 'limit',
    iif(limitScope = 'rule', 'range', 'address'), NULL),
  note, expiresAt, createdAt, coalesce(updatedAt, createdAt), changedBy
FROM access_rules
WHERE kind = 'addresses' AND addresses ->> '$[0]' LIKE '%/%';

DROP TABLE access_rules;

DROP TRIGGER requests_refusal_counted;
DROP TABLE request_refusals;
DROP TRIGGER requests_rule_counted;
DROP TABLE request_rule_days;
DROP INDEX requests_rule;
ALTER TABLE requests DROP COLUMN refusal;
ALTER TABLE requests RENAME COLUMN ruleId TO rangeId;
