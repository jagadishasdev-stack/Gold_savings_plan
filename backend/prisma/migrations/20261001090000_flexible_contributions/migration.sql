-- AlterTable
ALTER TABLE "schemes" ADD COLUMN     "contribution_model" VARCHAR(30) NOT NULL DEFAULT 'FIXED_INSTALLMENT';

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "contribution_model" VARCHAR(30) NOT NULL DEFAULT 'FIXED_INSTALLMENT',
ADD COLUMN     "contribution_rules" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "installments" ADD COLUMN     "contribution_key" VARCHAR(100);

-- CreateIndex
CREATE UNIQUE INDEX "installments_enrollment_id_contribution_key_key" ON "installments"("enrollment_id", "contribution_key");

