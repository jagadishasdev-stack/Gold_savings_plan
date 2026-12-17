-- AlterTable
ALTER TABLE "notification_preferences" ADD COLUMN     "push_enabled" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "whatsapp_enabled" SET DEFAULT false;

-- CreateTable
CREATE TABLE "order_checkouts" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "provider_order_id" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_checkouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_captures" (
    "id" UUID NOT NULL,
    "checkout_id" UUID NOT NULL,
    "provider_payment_id" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "requires_attention" BOOLEAN NOT NULL DEFAULT false,
    "refund_state" VARCHAR(20) NOT NULL DEFAULT 'NONE',
    "provider_refund_id" VARCHAR(100),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_captures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_devices" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token" VARCHAR(4096) NOT NULL,
    "platform" VARCHAR(20) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "push_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "channel" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(500),
    "delivered_at" TIMESTAMPTZ(3),

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_checkouts_order_id_key" ON "order_checkouts"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_checkouts_provider_order_id_key" ON "order_checkouts"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_captures_provider_payment_id_key" ON "order_captures"("provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_captures_provider_refund_id_key" ON "order_captures"("provider_refund_id");

-- CreateIndex
CREATE UNIQUE INDEX "push_devices_token_key" ON "push_devices"("token");

-- CreateIndex
CREATE INDEX "push_devices_customer_id_idx" ON "push_devices"("customer_id");

-- CreateIndex
CREATE INDEX "notification_deliveries_status_available_at_idx" ON "notification_deliveries"("status", "available_at");

-- CreateIndex
CREATE UNIQUE INDEX "notification_deliveries_notification_id_channel_key" ON "notification_deliveries"("notification_id", "channel");

-- AddForeignKey
ALTER TABLE "order_checkouts" ADD CONSTRAINT "order_checkouts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_captures" ADD CONSTRAINT "order_captures_checkout_id_fkey" FOREIGN KEY ("checkout_id") REFERENCES "order_checkouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing defaults were never explicit consent for external delivery.
UPDATE notification_preferences SET whatsapp_enabled = false;
ALTER TABLE order_captures ADD CONSTRAINT order_capture_amount_positive CHECK (amount > 0);
CREATE TRIGGER order_checkouts_no_delete BEFORE DELETE ON order_checkouts FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER order_captures_no_delete BEFORE DELETE ON order_captures FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
