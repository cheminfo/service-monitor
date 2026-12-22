-- The token itself, so an operator copies it again; NULL for the other rules and
-- for a token created before.
ALTER TABLE access_rules ADD COLUMN token TEXT;
