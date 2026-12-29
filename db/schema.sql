-- ClutchScale 3D Spatial Booking Postgres Schema
CREATE TABLE IF NOT EXISTS spatial_zones (
  id text PRIMARY KEY,
  venue_key text NOT NULL DEFAULT 'restaurant',
  name text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  capacity_min int NOT NULL DEFAULT 1,
  capacity_max int NOT NULL DEFAULT 8,
  min_spend_label text NOT NULL DEFAULT '',
  open_hour int NOT NULL DEFAULT 17,
  close_hour int NOT NULL DEFAULT 23,
  accent text NOT NULL DEFAULT '#f59e0b',
  geometry_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS spatial_bookings (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  zone_id text NOT NULL REFERENCES spatial_zones(id) ON DELETE CASCADE,
  zone_name text NOT NULL,
  venue_name text NOT NULL,
  booking_date date NOT NULL,
  booking_time text NOT NULL,
  guests int NOT NULL,
  guest_name text NOT NULL,
  guest_email text NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spatial_bookings_zone_date_idx ON spatial_bookings(zone_id, booking_date, booking_time);
