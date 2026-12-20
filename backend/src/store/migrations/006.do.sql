-- A part of a route, such as an algorithm chosen by a parameter, is a field of
-- its own. It was named with its route, `/v1/items?mode=full`, which this
-- splits wherever it was kept. `''` is for the route itself.
DROP TRIGGER requests_counted;

ALTER TABLE requests ADD COLUMN part TEXT NOT NULL DEFAULT '';
UPDATE requests
SET route = substr(route, 1, instr(route, '?') - 1),
  part = substr(route, instr(route, '=') + 1)
WHERE route GLOB '*[?]*=*';

CREATE TABLE request_hours_next (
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

INSERT INTO request_hours_next
SELECT hour,
  iif(route GLOB '*[?]*=*', substr(route, 1, instr(route, '?') - 1), route),
  iif(route GLOB '*[?]*=*', substr(route, instr(route, '=') + 1), ''),
  source, access, sum(requests), sum(clientErrors), sum(serverErrors),
  sum(durationMs)
FROM request_hours
GROUP BY 1, 2, 3, 4, 5;

DROP TABLE request_hours;
ALTER TABLE request_hours_next RENAME TO request_hours;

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

CREATE TABLE access_routes_next (
  route TEXT NOT NULL,
  part TEXT NOT NULL,
  -- Whether the part is open only to the rules that name it and to the tokens
  -- that cover it.
  needsToken INTEGER NOT NULL CHECK (needsToken IN (0, 1)),
  PRIMARY KEY (route, part),
  CHECK (part != '' OR needsToken = 0)
) STRICT, WITHOUT ROWID;

INSERT INTO access_routes_next
SELECT
  iif(route GLOB '*[?]*=*', substr(route, 1, instr(route, '?') - 1), route),
  iif(route GLOB '*[?]*=*', substr(route, instr(route, '=') + 1), ''),
  max(needsToken AND route GLOB '*[?]*=*')
FROM access_routes
GROUP BY 1, 2;

DROP TABLE access_routes;
ALTER TABLE access_routes_next RENAME TO access_routes;

-- What the parts are, such as `algorithm`; '' when no route has any.
ALTER TABLE access_settings ADD COLUMN partName TEXT NOT NULL DEFAULT '';

-- [{ route, part, policy, limits }]: a null part is every one of the route the
-- others do not name.
UPDATE access_rules SET routes = (
  SELECT json_group_array(
    json_object(
      'route', iif(name GLOB '*[?]*=*',
        substr(name, 1, instr(name, '?') - 1), name),
      'part', iif(name GLOB '*[?]*=*',
        substr(name, instr(name, '=') + 1), NULL),
      'policy', policy, 'limits', json(limits)) ORDER BY position)
  FROM (
    SELECT key AS position, value ->> '$.route' AS name,
      value ->> '$.policy' AS policy, value -> '$.limits' AS limits
    FROM json_each(access_rules.routes)
  )
);

UPDATE access_usage
SET caller = substr(caller, 1, instr(caller, '?') - 1) || ' '
  || substr(caller, instr(caller, '=') + 1)
WHERE caller GLOB '*[?]*=*';
