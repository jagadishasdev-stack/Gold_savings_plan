-- AlterTable
ALTER TABLE "family_ledger_entries" ADD COLUMN     "refund_id" UUID;

-- CreateTable
CREATE TABLE "family_refunds" (
    "id" UUID NOT NULL,
    "capture_id" UUID NOT NULL,
    "provider_refund_id" VARCHAR(100),
    "status" VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
    "reason" VARCHAR(500) NOT NULL,
    "requested_by" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),

    CONSTRAINT "family_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "family_refunds_capture_id_key" ON "family_refunds"("capture_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_refunds_provider_refund_id_key" ON "family_refunds"("provider_refund_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_ledger_entries_refund_id_key" ON "family_ledger_entries"("refund_id");

-- AddForeignKey
ALTER TABLE "family_ledger_entries" ADD CONSTRAINT "family_ledger_entries_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "family_refunds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_refunds" ADD CONSTRAINT "family_refunds_capture_id_fkey" FOREIGN KEY ("capture_id") REFERENCES "family_captures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

