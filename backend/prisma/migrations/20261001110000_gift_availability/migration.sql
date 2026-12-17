-- AlterTable
ALTER TABLE "family_gifts" ADD COLUMN     "branch_id" UUID,
ADD COLUMN     "ends_at" TIMESTAMPTZ(3),
ADD COLUMN     "starts_at" TIMESTAMPTZ(3);

-- AddForeignKey
ALTER TABLE "family_gifts" ADD CONSTRAINT "family_gifts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A gift's availability window must be ordered when both ends are set.
ALTER TABLE family_gifts ADD CONSTRAINT family_gift_window CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at);
