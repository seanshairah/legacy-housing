-- Identity: typed one-time codes with bounded attempts, lockout and SMS second factor.
ALTER TABLE "Challenge" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Challenge" ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'EMAIL';
CREATE INDEX "Challenge_userId_kind_consumedAt_idx" ON "Challenge"("userId","kind","consumedAt");
ALTER TABLE "User" ADD COLUMN "failedLogins" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "lockedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "smsMfa" BOOLEAN NOT NULL DEFAULT false;

-- Notifications: WhatsApp preference and independent per-channel delivery records.
ALTER TABLE "NotificationPreference" ADD COLUMN "whatsapp" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "Delivery" (
  "id" TEXT NOT NULL,
  "outboxEventId" TEXT NOT NULL,
  "userId" TEXT,
  "channel" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deliveredAt" TIMESTAMP(3),
  CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Delivery_channel_check" CHECK ("channel" IN ('EMAIL','SMS','WHATSAPP')),
  CONSTRAINT "Delivery_state_check" CHECK ("state" IN ('PENDING','DELIVERED','SKIPPED','FAILED','DEFERRED'))
);
CREATE UNIQUE INDEX "Delivery_outboxEventId_channel_key" ON "Delivery"("outboxEventId","channel");
CREATE INDEX "Delivery_channel_state_deliveredAt_idx" ON "Delivery"("channel","state","deliveredAt");
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_outboxEventId_fkey" FOREIGN KEY ("outboxEventId") REFERENCES "OutboxEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Payments: express mobile checkout channel and authoritative status polling cadence.
ALTER TABLE "Payment" ADD COLUMN "paynowChannel" TEXT NOT NULL DEFAULT 'WEB';
ALTER TABLE "Payment" ADD COLUMN "lastPolledAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_paynowChannel_check" CHECK ("paynowChannel" IN ('WEB','ECOCASH','ONEMONEY'));
CREATE INDEX "Payment_method_status_idx" ON "Payment"("method","status");

-- Support: escalation tier so each tier notifies once instead of daily.
ALTER TABLE "Ticket" ADD COLUMN "escalationLevel" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Ticket" ADD COLUMN "escalatedAt" TIMESTAMP(3);
