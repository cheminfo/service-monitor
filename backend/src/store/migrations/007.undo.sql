-- A token is a rule of its own again: its rule's addresses and way of counting,
-- and what its rule said of its line. A disabled rule is enabled again.
DROP INDEX request_address_days_address;

CREATE TABLE access_rules_previous (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('everyone', 'addresses', 'token')),
  label TEXT NOT NULL,
  addresses TEXT NOT NULL,
  routes TEXT NOT NULL,
  limitScope TEXT NOT NULL CHECK (limitScope IN ('address', 'rule')),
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

INSERT INTO access_rules_previous
  (id, kind, label, addresses, routes, limitScope, hash, hint, note,
   expiresAt, createdAt, updatedAt, changedBy)
SELECT id, kind, label, addresses, routes, limitScope, hash, hint, note,
  expiresAt, createdAt, updatedAt, changedBy
FROM access_rules WHERE kind != 'token';

INSERT INTO access_rules_previous
  (id, kind, label, addresses, routes, limitScope, hash, hint, note,
   expiresAt, createdAt, updatedAt, changedBy)
SELECT token.id, 'token', token.label, parent.addresses,
  json_array(json_object(
    'route', token.route, 'part', token.part,
    'policy', coalesce(said.value ->> '$.policy', 'block'),
    'limits', coalesce(said.value -> '$.limits', json('[]')))),
  parent.limitScope, token.hash, token.hint, token.note, token.expiresAt,
  token.createdAt, token.updatedAt, token.changedBy
FROM access_rules AS token
JOIN access_rules AS parent ON parent.id = token.parentId
LEFT JOIN json_each(parent.routes) AS said ON said.key = (
  SELECT key FROM json_each(parent.routes)
  WHERE coalesce(value ->> '$.route', token.route) = token.route
    AND (value ->> '$.part' IS NULL
      OR (value ->> '$.part' = token.part AND value ->> '$.policy' != 'block'))
  ORDER BY value ->> '$.part' IS NULL, value ->> '$.route' IS NULL
  LIMIT 1
)
WHERE token.kind = 'token';

UPDATE sqlite_sequence
SET seq = (SELECT seq FROM sqlite_sequence WHERE name = 'access_rules')
WHERE name = 'access_rules_previous';

DROP TABLE access_rules;
ALTER TABLE access_rules_previous RENAME TO access_rules;

CREATE UNIQUE INDEX access_rules_everyone ON access_rules (kind)
  WHERE kind = 'everyone';
