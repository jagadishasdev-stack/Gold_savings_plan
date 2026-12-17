-- AlterEnum
ALTER TYPE "DocumentKind" ADD VALUE 'FAMILY_TERMS';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'GOLD_RATE';

-- AlterTable
ALTER TABLE "notification_preferences" ADD COLUMN     "gold_rate_updates" BOOLEAN NOT NULL DEFAULT false;

