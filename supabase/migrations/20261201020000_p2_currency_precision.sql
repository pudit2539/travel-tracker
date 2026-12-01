-- ====================================================================
-- P2.2 MIGRATION: MULTI-CURRENCY DECIMAL PRECISION & HISTORICAL EXCHANGE RATE
-- Prevents floating-point rounding drift and preserves per-expense historical FX
-- ====================================================================

ALTER TABLE public.trips
  ALTER COLUMN total_budget TYPE NUMERIC(12, 2) USING ROUND(COALESCE(total_budget, 0)::numeric, 2);

ALTER TABLE public.expenses
  ALTER COLUMN amount TYPE NUMERIC(12, 2) USING ROUND(COALESCE(amount, 0)::numeric, 2),
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(12, 6);
