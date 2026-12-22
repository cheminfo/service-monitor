-- A rule refuses what it does not allow, and no other rule is asked after it.
-- Each route it opened by a line for every route gets a line of its own, and
-- what a rule of addresses left to everyone's, it says itself.
CREATE TABLE access_lines AS
SELECT access_rules.id AS ruleId, line.value ->> '$.route' AS route,
  line.value ->> '$.part' AS part, line.value ->> '$.policy' AS policy,
  line.value ->> '$.limits' AS limits
FROM access_rules, json_each(access_rules.routes) AS line
WHERE access_rules.kind != 'token';

INSERT INTO access_lines (ruleId, route, part, policy, limits)
SELECT others.ruleId, place.route, NULL, others.policy, others.limits
FROM access_lines AS others
JOIN access_routes AS place ON place.part = ''
WHERE others.route IS NULL AND others.policy != 'block' AND NOT EXISTS (
  SELECT 1 FROM access_lines AS known
  WHERE known.ruleId = others.ruleId AND known.route = place.route
    AND known.part IS NULL
);

-- A part that needs a token was left to everyone's by any line but its own.
INSERT INTO access_lines (ruleId, route, part, policy, limits)
SELECT rule.id, line.route, line.part, line.policy, line.limits
FROM access_rules AS rule
JOIN access_rules AS everyone ON everyone.kind = 'everyone'
JOIN access_lines AS line
  ON line.ruleId = everyone.id AND line.route IS NOT NULL
LEFT JOIN access_routes AS place
  ON place.route = line.route AND place.part = coalesce(line.part, '')
WHERE rule.kind = 'addresses'
  AND NOT (coalesce(place.needsToken, 0) AND line.policy = 'block')
  AND NOT EXISTS (
    SELECT 1 FROM access_lines AS known
    WHERE known.ruleId = rule.id
      AND coalesce(known.route, line.route) = line.route
      AND (
        (known.route IS NOT NULL AND known.part IS line.part)
        OR (known.part IS NULL
          AND (known.policy = 'block' OR NOT coalesce(place.needsToken, 0)))
      )
  );

DELETE FROM access_lines WHERE route IS NULL;
INSERT INTO access_lines (ruleId, route, part, policy, limits)
SELECT id, NULL, NULL, 'block', '[]' FROM access_rules WHERE kind != 'token';

-- Without a route declared, nothing was guarded yet: the rules are as written.
UPDATE access_rules SET routes = (
  SELECT json_group_array(
    json_object('route', route, 'part', part, 'policy', policy,
      'limits', json(limits))
    ORDER BY coalesce(route, ''), coalesce(part, ''))
  FROM access_lines WHERE ruleId = access_rules.id
)
WHERE kind != 'token' AND EXISTS (SELECT 1 FROM access_routes);

DROP TABLE access_lines;
