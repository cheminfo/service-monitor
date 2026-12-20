-- A part is named with its route again: `/v1/items?mode=full`.
DROP TRIGGER requests_counted;

UPDATE access_rules SET routes = (
  SELECT json_group_array(
    json_object(
      'route', iif(part IS NULL, route, route || '?' || partName || '=' || part),
      'policy', policy, 'limits', json(limits)) ORDER BY position)
  FROM (
    SELECT key AS position, value ->> '$.route' AS route,
      value ->> '$.part' AS part, value ->> '$.policy' AS policy,
      value -> '$.limits' AS limits,
      (SELECT coalesce(nullif(partName, ''), 'part')
       FROM access_settings) AS partName
    FROM json_each(access_rules.routes)
  )
);

UPDATE access_usage SET caller = (
  SELECT substr(caller, 1, length(caller) - length(part) - 1) || '?'
    || (SELECT coalesce(nullif(partName, ''), 'part') FROM access_settings)
    || '=' || part
  FROM access_routes
  WHERE part != '' AND caller LIKE '% ' || route || ' ' || part
)
WHERE EXISTS (
  SELECT 1 FROM access_routes
  WHERE part != '' AND caller LIKE '% ' || route || ' ' || part
);

CREATE TABLE access_routes_previous (
  route TEXT PRIMARY KEY,
  needsToken INTEGER NOT NULL DEFAULT 0 CHECK (needsToken IN (0, 1))
) STRICT, WITHOUT ROWID;

INSERT INTO access_routes_previous
SELECT iif(part = '', route, route || '?' || (SELECT coalesce(nullif(partName, ''), 'part')
    FROM access_settings) || '=' || part), needsToken
FROM access_routes;

DROP TABLE access_routes;
ALTER TABLE access_routes_previous RENAME TO access_routes;

UPDATE requests SET route = route || '?' || (SELECT coalesce(nullif(partName, ''), 'part')
    FROM access_settings) || '=' || part
WHERE part != '';
ALTER TABLE requests DROP COLUMN part;

CREATE TABLE request_hours_previous (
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

INSERT INTO request_hours_previous
SELECT hour, iif(part = '', route, route || '?' || (SELECT coalesce(nullif(partName, ''), 'part')
    FROM access_settings) || '=' || part),
  source, access, requests, clientErrors, serverErrors, durationMs
FROM request_hours;

DROP TABLE request_hours;
ALTER TABLE request_hours_previous RENAME TO request_hours;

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

ALTER TABLE access_settings DROP COLUMN partName;
