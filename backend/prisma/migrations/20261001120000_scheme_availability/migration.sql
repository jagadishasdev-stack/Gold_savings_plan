-- AlterEnum
ALTER TYPE "BenefitType" ADD VALUE 'GIFT';

-- AlterTable
ALTER TABLE "schemes" ADD COLUMN     "branch_ids" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "visible_to_customers" BOOLEAN NOT NULL DEFAULT true;

