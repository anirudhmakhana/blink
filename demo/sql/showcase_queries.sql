-- Revenue over time (daily)
SELECT
  DATE(created_at) AS day,
  SUM(amount_cents) / 100.0 AS revenue_usd
FROM orders
WHERE status = 'paid'
GROUP BY DATE(created_at)
ORDER BY day;

-- Top countries by paid revenue
SELECT
  u.country,
  SUM(o.amount_cents) / 100.0 AS revenue_usd
FROM orders o
JOIN users u ON o.user_id = u.id
WHERE o.status = 'paid'
GROUP BY u.country
ORDER BY revenue_usd DESC
LIMIT 10;

-- Active users by week (based on app_opened)
SELECT
  strftime('%Y-%W', occurred_at) AS year_week,
  COUNT(DISTINCT user_id) AS active_users
FROM events
WHERE event_name = 'app_opened'
GROUP BY strftime('%Y-%W', occurred_at)
ORDER BY year_week;

-- Conversion from checkout_started to paid_order
WITH funnel AS (
  SELECT
    user_id,
    MAX(CASE WHEN event_name = 'checkout_started' THEN 1 ELSE 0 END) AS started_checkout,
    MAX(CASE WHEN event_name = 'paid_order' THEN 1 ELSE 0 END) AS paid_order
  FROM events
  GROUP BY user_id
)
SELECT
  SUM(started_checkout) AS checkout_users,
  SUM(paid_order) AS paid_users,
  ROUND(
    CASE WHEN SUM(started_checkout) = 0 THEN 0
      ELSE (SUM(paid_order) * 100.0) / SUM(started_checkout)
    END,
    2
  ) AS conversion_pct
FROM funnel;
