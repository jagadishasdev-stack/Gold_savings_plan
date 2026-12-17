-- AlterTable
ALTER TABLE "family_rewards" ADD COLUMN     "member_id" UUID;

-- CreateTable
CREATE TABLE "daily_report_snapshots" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "report_date" DATE NOT NULL,
    "data" JSONB NOT NULL,
    "generated_by" VARCHAR(40) NOT NULL,
    "generated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_report_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_report_snapshots_tenant_id_report_date_key" ON "daily_report_snapshots"("tenant_id", "report_date");

-- CreateIndex
CREATE INDEX "family_rewards_status_earned_at_idx" ON "family_rewards"("status", "earned_at");

-- AddForeignKey
ALTER TABLE "daily_report_snapshots" ADD CONSTRAINT "daily_report_snapshots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_rewards" ADD CONSTRAINT "family_rewards_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "family_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

