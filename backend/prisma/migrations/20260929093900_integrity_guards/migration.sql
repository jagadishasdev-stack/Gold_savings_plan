-- ─────────────────────────────────────────────────────────────────────────────
-- Database-level financial integrity guards.
-- These protect the data even if application code (or a person with SQL access
-- through the app role) attempts to rewrite history.
-- ─────────────────────────────────────────────────────────────────────────────

-- Append-only tables: ledger, audit trail, gold rates, raw webhooks payloads.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: table is append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER gold_rates_append_only
  BEFORE UPDATE OR DELETE ON gold_rates
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Webhooks: payload is immutable, only processing bookkeeping may change.
CREATE OR REPLACE FUNCTION payment_webhooks_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'DELETE on payment_webhooks is not allowed' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.event_id IS DISTINCT FROM OLD.event_id
     OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.signature_valid IS DISTINCT FROM OLD.signature_valid THEN
    RAISE EXCEPTION 'payment_webhooks payload is immutable' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payment_webhooks_immutable
  BEFORE UPDATE OR DELETE ON payment_webhooks
  FOR EACH ROW EXECUTE FUNCTION payment_webhooks_guard();

-- Financial records are never hard-deleted.
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER payment_transactions_no_delete BEFORE DELETE ON payment_transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER installments_no_delete BEFORE DELETE ON installments
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER enrollments_no_delete BEFORE DELETE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Monetary sanity checks.
ALTER TABLE schemes
  ADD CONSTRAINT schemes_amounts_chk CHECK (
    installment_amount > 0 AND min_installment_amount > 0
    AND min_installment_amount <= installment_amount
    AND installment_amount <= max_installment_amount
    AND amount_step > 0
  ),
  ADD CONSTRAINT schemes_installment_count_chk CHECK (installment_count BETWEEN 1 AND 120);

ALTER TABLE enrollments
  ADD CONSTRAINT enrollments_amounts_chk CHECK (
    installment_amount > 0 AND total_contribution > 0
    AND total_paid >= 0 AND ledger_balance >= 0 AND benefit_credited >= 0
    AND paid_installments BETWEEN 0 AND installment_count
  );

ALTER TABLE installments ADD CONSTRAINT installments_amount_chk CHECK (amount > 0);
ALTER TABLE payments ADD CONSTRAINT payments_amount_chk CHECK (amount > 0 AND refunded_amount >= 0 AND refunded_amount <= amount);
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_amount_chk CHECK (amount > 0);
ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_amount_chk CHECK (amount > 0);
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_amount_chk CHECK (amount > 0 AND balance_after >= 0);
ALTER TABLE ledger_adjustments ADD CONSTRAINT ledger_adjustments_amount_chk CHECK (amount > 0);
ALTER TABLE gold_rates ADD CONSTRAINT gold_rates_rate_chk CHECK (rate_per_gram > 0);
ALTER TABLE redemption_requests ADD CONSTRAINT redemption_amounts_chk CHECK (
  total_contribution >= 0 AND benefit_amount >= 0 AND eligible_amount >= 0
);

-- Only one open redemption request per enrollment.
CREATE UNIQUE INDEX redemption_requests_one_open_per_enrollment
  ON redemption_requests (enrollment_id)
  WHERE status IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED');

-- Only one in-flight online payment per installment.
CREATE UNIQUE INDEX payments_one_inflight_per_installment
  ON payments (installment_id)
  WHERE status IN ('INITIATED', 'PENDING');
