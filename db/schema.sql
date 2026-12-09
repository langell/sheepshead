-- Created automatically on first request; included here for reference / manual setup.
CREATE TABLE IF NOT EXISTS rooms (
  code text PRIMARY KEY,
  version integer NOT NULL,
  state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Optional housekeeping: DELETE FROM rooms WHERE updated_at < now() - interval '7 days';
