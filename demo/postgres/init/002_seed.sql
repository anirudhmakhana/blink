INSERT INTO users (email, country, plan, signed_up_at) VALUES
  ('ada@example.com', 'US', 'starter', '2025-11-01T10:15:00Z'),
  ('ben@example.com', 'TH', 'pro', '2025-11-03T12:20:00Z'),
  ('cora@example.com', 'IN', 'starter', '2025-11-05T08:00:00Z'),
  ('dev@example.com', 'US', 'enterprise', '2025-11-07T14:35:00Z'),
  ('ema@example.com', 'BR', 'pro', '2025-11-10T16:10:00Z'),
  ('finn@example.com', 'TH', 'starter', '2025-11-12T09:50:00Z'),
  ('gia@example.com', 'US', 'pro', '2025-11-15T13:00:00Z'),
  ('hiro@example.com', 'JP', 'starter', '2025-11-20T11:40:00Z');

INSERT INTO orders (user_id, amount_cents, status, created_at) VALUES
  (1, 9900, 'paid', '2025-12-01T03:10:00Z'),
  (2, 14900, 'paid', '2025-12-02T07:40:00Z'),
  (3, 9900, 'failed', '2025-12-03T19:22:00Z'),
  (4, 49900, 'paid', '2025-12-04T05:55:00Z'),
  (5, 14900, 'paid', '2025-12-06T15:12:00Z'),
  (6, 9900, 'refunded', '2025-12-08T21:41:00Z'),
  (7, 14900, 'paid', '2025-12-09T10:08:00Z'),
  (2, 14900, 'paid', '2025-12-10T18:30:00Z'),
  (8, 9900, 'paid', '2025-12-11T22:10:00Z'),
  (1, 9900, 'paid', '2025-12-12T06:05:00Z'),
  (5, 14900, 'paid', '2025-12-13T12:00:00Z'),
  (4, 49900, 'paid', '2025-12-14T01:27:00Z');

INSERT INTO events (user_id, event_name, occurred_at) VALUES
  (1, 'app_opened', '2025-12-01T03:00:00Z'),
  (2, 'app_opened', '2025-12-01T03:05:00Z'),
  (2, 'checkout_started', '2025-12-02T07:20:00Z'),
  (4, 'checkout_started', '2025-12-04T05:30:00Z'),
  (4, 'paid_order', '2025-12-04T05:55:00Z'),
  (5, 'paid_order', '2025-12-06T15:12:00Z'),
  (7, 'paid_order', '2025-12-09T10:08:00Z'),
  (8, 'paid_order', '2025-12-11T22:10:00Z'),
  (1, 'paid_order', '2025-12-12T06:05:00Z'),
  (4, 'paid_order', '2025-12-14T01:27:00Z');
