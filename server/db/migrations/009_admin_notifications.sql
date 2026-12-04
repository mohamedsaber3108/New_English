-- 009_admin_notifications (ADM-16): the console's in-app inbox. One row per alert rule and condition (dedupe_key),
-- raised when a rule in server/alerts.js finds its condition and resolved when it clears. Titles and details are fixed
-- text plus counts, never a name, email, phone or message. Acknowledge and snooze need a reason and are audited.
-- In-app only: nothing here sends email, WhatsApp or any other outside message.
CREATE TABLE admin_notifications (
  id              text PRIMARY KEY,
  rule            text NOT NULL,
  dedupe_key      text NOT NULL UNIQUE,
  severity        text NOT NULL CHECK (severity IN ('high', 'medium', 'low')),
  count           integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  first_seen_at   timestamptz NOT NULL,
  last_seen_at    timestamptz NOT NULL,
  resolved_at     timestamptz,
  acked_at        timestamptz,
  acked_by        text,
  ack_reason      text,
  snoozed_until   timestamptz,
  snoozed_by      text,
  snooze_reason   text
);
CREATE INDEX admin_notifications_open_idx ON admin_notifications (resolved_at, last_seen_at DESC);
