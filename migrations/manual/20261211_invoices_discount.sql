-- Whole-invoice discount on invoices. All figures are ex GST.
--
-- discount_amount  dollars taken off the ex-GST subtotal (after per-line discounts).
-- discount_type    'fixed' or 'percentage'.
-- discount_value   what was typed, so a percent reopens as a percent.
--
-- Nullable, no default, no backfill. Older invoices keep a negative
-- "Discount" line in items and leave these null.
--
-- Idempotent. Also applied at boot by the "invoices-discount" migration in
-- server/schemaMigrations.ts.
--
-- Do not run db:push. Boot migration adds the columns on deploy.

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_amount numeric(10, 2);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_type text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_value numeric(10, 2);
