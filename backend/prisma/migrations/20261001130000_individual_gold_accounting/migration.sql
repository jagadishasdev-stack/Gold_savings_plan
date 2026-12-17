-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "accounting_mode" VARCHAR(30) NOT NULL DEFAULT 'MONEY_SAVINGS',
ADD COLUMN     "gold_balance" DECIMAL(18,6) NOT NULL DEFAULT 0,
ADD COLUMN     "gold_purity" "GoldPurity";

-- AlterTable
ALTER TABLE "ledger_entries" ADD COLUMN     "gold_balance_after" DECIMAL(18,6) NOT NULL DEFAULT 0,
ADD COLUMN     "gold_weight" DECIMAL(18,6) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "gold_purity" "GoldPurity",
ADD COLUMN     "gold_rate" DECIMAL(12,2),
ADD COLUMN     "gold_rate_at" TIMESTAMPTZ(3),
ADD COLUMN     "gold_weight" DECIMAL(18,6);

-- AlterTable
ALTER TABLE "schemes" ADD COLUMN     "accounting_mode" VARCHAR(30) NOT NULL DEFAULT 'MONEY_SAVINGS',
ADD COLUMN     "gold_purity" "GoldPurity";


-- Gold plans must name a purity; money plans must not.
ALTER TABLE schemes ADD CONSTRAINT scheme_accounting_mode CHECK ((accounting_mode = 'MONEY_SAVINGS' AND gold_purity IS NULL) OR (accounting_mode = 'GOLD_WEIGHT_ACCUMULATION' AND gold_purity IS NOT NULL));
ALTER TABLE enrollments ADD CONSTRAINT enrollment_accounting_mode CHECK ((accounting_mode = 'MONEY_SAVINGS' AND gold_purity IS NULL) OR (accounting_mode = 'GOLD_WEIGHT_ACCUMULATION' AND gold_purity IS NOT NULL));
ALTER TABLE enrollments ADD CONSTRAINT enrollment_gold_nonnegative CHECK (gold_balance >= 0);
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_gold_chk CHECK (gold_weight >= 0 AND gold_balance_after >= 0);
-- A quote is all-or-nothing, and a credited weight needs the quote it came from.
ALTER TABLE payments ADD CONSTRAINT payments_gold_quote CHECK ((gold_rate IS NULL AND gold_purity IS NULL AND gold_rate_at IS NULL AND gold_weight IS NULL) OR (gold_rate > 0 AND gold_purity IS NOT NULL AND gold_rate_at IS NOT NULL AND (gold_weight IS NULL OR gold_weight >= 0)));
