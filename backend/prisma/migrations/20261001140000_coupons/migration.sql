-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "coupon_code" VARCHAR(40),
ADD COLUMN     "coupon_discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "coupon_id" UUID;

-- CreateTable
CREATE TABLE "coupons" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "discount_type" "DiscountType" NOT NULL,
    "discount_value" DECIMAL(14,2) NOT NULL,
    "max_discount" DECIMAL(14,2),
    "min_order_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "usage_limit" INTEGER,
    "per_customer_limit" INTEGER NOT NULL DEFAULT 1,
    "valid_from" TIMESTAMPTZ(3) NOT NULL,
    "valid_to" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coupons_tenant_id_code_key" ON "coupons"("tenant_id", "code");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE coupons ADD CONSTRAINT coupon_values CHECK (discount_type IN ('PERCENT','FLAT') AND discount_value > 0 AND (discount_type <> 'PERCENT' OR discount_value <= 100) AND min_order_value >= 0 AND (max_discount IS NULL OR max_discount > 0) AND (usage_limit IS NULL OR usage_limit > 0) AND per_customer_limit > 0 AND (valid_to IS NULL OR valid_to > valid_from));
ALTER TABLE orders ADD CONSTRAINT order_coupon_discount CHECK (coupon_discount >= 0);
