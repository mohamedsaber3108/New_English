-- 019_mpgs_checkout: Mastercard Gateway (MPGS) hosted checkout. Additive: two nullable columns on orders.
-- payment_provider: 'mpgs' for orders paid through the bank's gateway (Paymob orders keep NULL).
-- gateway_session_id: the checkout session the gateway opened for the order (not a secret; no card data is stored).
ALTER TABLE orders ADD COLUMN payment_provider text;
ALTER TABLE orders ADD COLUMN gateway_session_id text;
