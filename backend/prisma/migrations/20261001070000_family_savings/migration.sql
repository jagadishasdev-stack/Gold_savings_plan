-- CreateTable
CREATE TABLE "family_plans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "scheme_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "min_members" INTEGER NOT NULL,
    "max_members" INTEGER NOT NULL,
    "minimum_amount" DECIMAL(14,2) NOT NULL,
    "maximum_amount" DECIMAL(14,2) NOT NULL,
    "duration_months" INTEGER NOT NULL,
    "target_amount" DECIMAL(14,2),
    "accounting_mode" VARCHAR(30) NOT NULL,
    "purity" "GoldPurity",
    "redemption_mode" VARCHAR(30) NOT NULL,
    "approval_percent" INTEGER NOT NULL DEFAULT 100,
    "gifts_enabled" BOOLEAN NOT NULL DEFAULT false,
    "milestones" JSONB NOT NULL DEFAULT '[]',
    "branch_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "terms" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "family_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_groups" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "owner_customer_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "family_type" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "rules_snapshot" JSONB NOT NULL,
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "gold_balance" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "maturity_date" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "family_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_members" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "role" VARCHAR(20) NOT NULL DEFAULT 'MEMBER',
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),

    CONSTRAINT "family_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_invitations" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "invited_by" UUID NOT NULL,
    "invitee_mobile" VARCHAR(15),
    "token_hash" VARCHAR(64) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'INVITED',
    "accepted_by" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_payments" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "provider" VARCHAR(30) NOT NULL,
    "provider_order_id" VARCHAR(100) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "gold_rate" DECIMAL(12,2),
    "gold_purity" "GoldPurity",
    "rate_timestamp" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_captures" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "provider_payment_id" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "applied" BOOLEAN NOT NULL,
    "requires_attention" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_captures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_contributions" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "receipt_number" VARCHAR(40) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "gold_purity" "GoldPurity",
    "gold_rate" DECIMAL(12,2),
    "gold_weight" DECIMAL(18,6),
    "rate_timestamp" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_ledger_entries" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "contribution_id" UUID,
    "redemption_id" UUID,
    "type" VARCHAR(30) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "gold_weight" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "balance_after" DECIMAL(14,2) NOT NULL,
    "gold_balance_after" DECIMAL(18,6) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_gifts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "image_url" VARCHAR(500),
    "sku" VARCHAR(60),
    "stock" INTEGER NOT NULL,
    "allow_backorder" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "terms" TEXT NOT NULL,

    CONSTRAINT "family_gifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_reward_rules" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "gift_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "trigger" VARCHAR(30) NOT NULL,
    "minimum_amount" DECIMAL(14,2) NOT NULL,
    "required_contributions" INTEGER NOT NULL DEFAULT 1,
    "required_members" INTEGER NOT NULL DEFAULT 1,
    "consecutive_months" INTEGER NOT NULL DEFAULT 1,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "family_reward_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_rewards" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "rule_id" UUID NOT NULL,
    "dedupe_key" VARCHAR(100) NOT NULL,
    "gift_snapshot" JSONB NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'EARNED',
    "earned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_reward_fulfillments" (
    "id" UUID NOT NULL,
    "reward_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "notes" VARCHAR(500) NOT NULL,
    "reference" VARCHAR(160),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_reward_fulfillments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_redemptions" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
    "amount" DECIMAL(14,2) NOT NULL,
    "gold_weight" DECIMAL(18,6) NOT NULL,
    "eligible_customer_ids" UUID[],
    "approval_customer_ids" UUID[],
    "required_approvals" INTEGER NOT NULL,
    "reviewed_by" UUID,
    "notes" VARCHAR(500),
    "reference" VARCHAR(160),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "family_plans_tenant_id_enabled_idx" ON "family_plans"("tenant_id", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "family_groups_code_key" ON "family_groups"("code");

-- CreateIndex
CREATE INDEX "family_groups_tenant_id_branch_id_created_at_idx" ON "family_groups"("tenant_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "family_groups_status_maturity_date_idx" ON "family_groups"("status", "maturity_date");

-- CreateIndex
CREATE INDEX "family_members_customer_id_status_idx" ON "family_members"("customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "family_members_group_id_customer_id_key" ON "family_members"("group_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_invitations_token_hash_key" ON "family_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "family_invitations_group_id_status_idx" ON "family_invitations"("group_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "family_payments_provider_order_id_key" ON "family_payments"("provider_order_id");

-- CreateIndex
CREATE INDEX "family_payments_status_created_at_idx" ON "family_payments"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "family_payments_member_id_idempotency_key_key" ON "family_payments"("member_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "family_captures_provider_payment_id_key" ON "family_captures"("provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_contributions_payment_id_key" ON "family_contributions"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_contributions_receipt_number_key" ON "family_contributions"("receipt_number");

-- CreateIndex
CREATE INDEX "family_contributions_group_id_created_at_idx" ON "family_contributions"("group_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "family_ledger_entries_contribution_id_key" ON "family_ledger_entries"("contribution_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_ledger_entries_redemption_id_key" ON "family_ledger_entries"("redemption_id");

-- CreateIndex
CREATE INDEX "family_ledger_entries_group_id_created_at_idx" ON "family_ledger_entries"("group_id", "created_at");

-- CreateIndex
CREATE INDEX "family_gifts_tenant_id_idx" ON "family_gifts"("tenant_id");

-- CreateIndex
CREATE INDEX "family_reward_rules_plan_id_enabled_idx" ON "family_reward_rules"("plan_id", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "family_rewards_group_id_rule_id_dedupe_key_key" ON "family_rewards"("group_id", "rule_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "family_redemptions_group_id_status_idx" ON "family_redemptions"("group_id", "status");

-- AddForeignKey
ALTER TABLE "family_plans" ADD CONSTRAINT "family_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_plans" ADD CONSTRAINT "family_plans_scheme_id_fkey" FOREIGN KEY ("scheme_id") REFERENCES "schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_groups" ADD CONSTRAINT "family_groups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_groups" ADD CONSTRAINT "family_groups_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_groups" ADD CONSTRAINT "family_groups_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "family_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_groups" ADD CONSTRAINT "family_groups_owner_customer_id_fkey" FOREIGN KEY ("owner_customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_invitations" ADD CONSTRAINT "family_invitations_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_payments" ADD CONSTRAINT "family_payments_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_payments" ADD CONSTRAINT "family_payments_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "family_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_captures" ADD CONSTRAINT "family_captures_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "family_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_contributions" ADD CONSTRAINT "family_contributions_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_contributions" ADD CONSTRAINT "family_contributions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "family_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_contributions" ADD CONSTRAINT "family_contributions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "family_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_ledger_entries" ADD CONSTRAINT "family_ledger_entries_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_ledger_entries" ADD CONSTRAINT "family_ledger_entries_contribution_id_fkey" FOREIGN KEY ("contribution_id") REFERENCES "family_contributions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_ledger_entries" ADD CONSTRAINT "family_ledger_entries_redemption_id_fkey" FOREIGN KEY ("redemption_id") REFERENCES "family_redemptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_gifts" ADD CONSTRAINT "family_gifts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_reward_rules" ADD CONSTRAINT "family_reward_rules_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "family_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_reward_rules" ADD CONSTRAINT "family_reward_rules_gift_id_fkey" FOREIGN KEY ("gift_id") REFERENCES "family_gifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_rewards" ADD CONSTRAINT "family_rewards_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_rewards" ADD CONSTRAINT "family_rewards_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "family_reward_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_reward_fulfillments" ADD CONSTRAINT "family_reward_fulfillments_reward_id_fkey" FOREIGN KEY ("reward_id") REFERENCES "family_rewards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_redemptions" ADD CONSTRAINT "family_redemptions_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Financial facts cannot be overwritten or deleted. Corrections are new entries.
CREATE TRIGGER family_contributions_immutable BEFORE UPDATE OR DELETE ON family_contributions FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER family_captures_immutable BEFORE UPDATE OR DELETE ON family_captures FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER family_ledger_immutable BEFORE UPDATE OR DELETE ON family_ledger_entries FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER family_fulfillments_immutable BEFORE UPDATE OR DELETE ON family_reward_fulfillments FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER family_payments_no_delete BEFORE DELETE ON family_payments FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER family_members_no_delete BEFORE DELETE ON family_members FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER family_groups_no_delete BEFORE DELETE ON family_groups FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
ALTER TABLE family_plans ADD CONSTRAINT family_plan_limits CHECK (min_members >= 2 AND max_members >= min_members AND minimum_amount > 0 AND maximum_amount >= minimum_amount AND duration_months > 0 AND approval_percent BETWEEN 1 AND 100);
ALTER TABLE family_plans ADD CONSTRAINT family_plan_accounting CHECK ((accounting_mode = 'MONEY_SAVINGS' AND purity IS NULL) OR (accounting_mode = 'GOLD_WEIGHT_ACCUMULATION' AND purity IS NOT NULL));
ALTER TABLE family_contributions ADD CONSTRAINT family_contribution_positive CHECK (amount > 0 AND currency = 'INR');
ALTER TABLE family_contributions ADD CONSTRAINT family_contribution_gold CHECK ((gold_rate IS NULL AND gold_weight IS NULL AND gold_purity IS NULL AND rate_timestamp IS NULL) OR (gold_rate > 0 AND gold_weight >= 0 AND gold_purity IS NOT NULL AND rate_timestamp IS NOT NULL));
ALTER TABLE family_payments ADD CONSTRAINT family_payment_positive CHECK (amount > 0 AND currency = 'INR');
ALTER TABLE family_gifts ADD CONSTRAINT family_stock_nonnegative CHECK (stock >= 0 AND value >= 0);
ALTER TABLE family_groups ADD CONSTRAINT family_balance_nonnegative CHECK (balance >= 0 AND gold_balance >= 0);
CREATE UNIQUE INDEX family_one_open_redemption ON family_redemptions(group_id) WHERE status IN ('REQUESTED','APPROVED','COMPLETED');

-- Cross-table ownership constraints also protect against incorrectly scoped inserts.
CREATE FUNCTION check_family_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'family_groups' THEN
    IF NOT EXISTS (SELECT 1 FROM family_plans p JOIN customers c ON c.id=NEW.owner_customer_id JOIN branches b ON b.id=NEW.branch_id WHERE p.id=NEW.plan_id AND p.tenant_id=NEW.tenant_id AND c.tenant_id=NEW.tenant_id AND b.tenant_id=NEW.tenant_id) THEN RAISE EXCEPTION 'Family tenant mismatch'; END IF;
  ELSIF TG_TABLE_NAME = 'family_members' THEN
    IF NOT EXISTS (SELECT 1 FROM family_groups g JOIN customers c ON c.id=NEW.customer_id WHERE g.id=NEW.group_id AND g.tenant_id=c.tenant_id) THEN RAISE EXCEPTION 'Member tenant mismatch'; END IF;
  ELSIF TG_TABLE_NAME = 'family_payments' THEN
    IF NOT EXISTS (SELECT 1 FROM family_members m WHERE m.id=NEW.member_id AND m.group_id=NEW.group_id) THEN RAISE EXCEPTION 'Payment member mismatch'; END IF;
    IF TG_OP='UPDATE' AND (OLD.amount,OLD.group_id,OLD.member_id,OLD.provider_order_id,OLD.gold_rate,OLD.gold_purity,OLD.rate_timestamp) IS DISTINCT FROM (NEW.amount,NEW.group_id,NEW.member_id,NEW.provider_order_id,NEW.gold_rate,NEW.gold_purity,NEW.rate_timestamp) THEN RAISE EXCEPTION 'Payment facts are immutable'; END IF;
  ELSIF TG_TABLE_NAME = 'family_contributions' THEN
    IF NOT EXISTS (SELECT 1 FROM family_payments p WHERE p.id=NEW.payment_id AND p.member_id=NEW.member_id AND p.group_id=NEW.group_id AND p.amount=NEW.amount) THEN RAISE EXCEPTION 'Contribution payment mismatch'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER family_group_links BEFORE INSERT OR UPDATE ON family_groups FOR EACH ROW EXECUTE FUNCTION check_family_links();
CREATE TRIGGER family_member_links BEFORE INSERT OR UPDATE ON family_members FOR EACH ROW EXECUTE FUNCTION check_family_links();
CREATE TRIGGER family_payment_links BEFORE INSERT OR UPDATE ON family_payments FOR EACH ROW EXECUTE FUNCTION check_family_links();
CREATE TRIGGER family_contribution_links BEFORE INSERT ON family_contributions FOR EACH ROW EXECUTE FUNCTION check_family_links();
