-- A token opens one line of a rule: a part of a route that needs a token. It
-- is used from the rule's addresses, within the rule's limits, and goes with
-- the rule. Any rule but everyone's may be disabled.
CREATE TABLE access_rules_next (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('everyone', 'addresses', 'token')),
  label TEXT NOT NULL,
  -- The rule of a token, and the line it opens; NULL for the other rules.
  parentId INTEGER REFERENCES access_rules_next (id) ON DELETE CASCADE,
  route TEXT,
  part TEXT,
  -- JSON, ["192.0.2.0/24", "lab.example.org"]: '[]' for any address, and for a
  -- token, which takes its rule's.
  addresses TEXT NOT NULL,
  -- JSON, [{ route, part, policy, limits }]: '[]' for a token, which takes
  -- what its rule says of its line.
  routes TEXT NOT NULL,
  limitScope TEXT NOT NULL CHECK (limitScope IN ('address', 'rule')),
  hash TEXT UNIQUE,
  hint TEXT,
  note TEXT NOT NULL,
  -- 1 while the rule is skipped, as if it were removed.
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  expiresAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER,
  changedBy TEXT,
  CHECK ((kind = 'token') = (hash IS NOT NULL AND hint IS NOT NULL)),
  CHECK ((kind = 'token') = (parentId IS NOT NULL)),
  CHECK (kind != 'token' OR (route IS NOT NULL AND part IS NOT NULL
    AND addresses = '[]' AND routes = '[]')),
  CHECK (kind != 'everyone'
    OR (addresses = '[]' AND expiresAt IS NULL AND disabled = 0)),
  CHECK (kind != 'addresses' OR addresses != '[]')
) STRICT;

INSERT INTO access_rules_next
  (id, kind, label, addresses, routes, limitScope, note, expiresAt, createdAt,
   updatedAt, changedBy)
SELECT id, kind, label, addresses, routes, limitScope, note, expiresAt,
  createdAt, updatedAt, changedBy
FROM access_rules WHERE kind != 'token';

-- A token becomes one of the rule with the same addresses, opening the first
-- part needing a token that it opened. One it can be given to no rule, or that
-- opened no such part, is removed: it would be refused anyway or open more.
WITH opened AS (
  SELECT token.id, line.route, line.part,
    row_number() OVER (PARTITION BY token.id ORDER BY line.route, line.part)
      AS position
  FROM access_rules AS token
  JOIN access_routes AS line ON line.needsToken = 1
  WHERE token.kind = 'token' AND 'block' != (
    SELECT value ->> '$.policy' FROM json_each(token.routes)
    WHERE coalesce(value ->> '$.route', line.route) = line.route
      AND coalesce(value ->> '$.part', line.part) = line.part
    ORDER BY value ->> '$.part' IS NULL, value ->> '$.route' IS NULL
    LIMIT 1
  )
)
INSERT INTO access_rules_next
  (id, kind, label, parentId, route, part, addresses, routes, limitScope,
   hash, hint, note, expiresAt, createdAt, updatedAt, changedBy)
SELECT token.id, 'token', token.label, parent.id, opened.route, opened.part,
  '[]', '[]', 'address', token.hash, token.hint, token.note, token.expiresAt,
  token.createdAt, token.updatedAt, token.changedBy
FROM access_rules AS token
JOIN opened ON opened.id = token.id AND opened.position = 1
JOIN access_rules AS parent
  ON parent.kind != 'token' AND parent.addresses = token.addresses;

-- An id is never given twice, so the next one follows the old table's.
UPDATE sqlite_sequence
SET seq = (SELECT seq FROM sqlite_sequence WHERE name = 'access_rules')
WHERE name = 'access_rules_next';

DROP TABLE access_rules;
ALTER TABLE access_rules_next RENAME TO access_rules;

CREATE UNIQUE INDEX access_rules_everyone ON access_rules (kind)
  WHERE kind = 'everyone';

-- What one address sent, for the page that tells it.
CREATE INDEX request_address_days_address
  ON request_address_days (address, day);
