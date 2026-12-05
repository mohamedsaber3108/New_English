-- 007_event_traffic (ADM-11): mark each usage event as live, test or demo traffic, so metrics count live traffic only.
-- Additive only: existing rows become 'live' (the column default). No data is removed.
ALTER TABLE analytics_events ADD COLUMN traffic text NOT NULL DEFAULT 'live' CHECK (traffic IN ('live', 'test', 'demo'));
