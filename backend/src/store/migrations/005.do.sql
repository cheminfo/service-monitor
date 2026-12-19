-- Whether a route, or a part of one, is open only to the rules that name it
-- and to the tokens that cover it.
ALTER TABLE access_routes
  ADD COLUMN needsToken INTEGER NOT NULL DEFAULT 0 CHECK (needsToken IN (0, 1));
