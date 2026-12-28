-- Messages for the agency's CRM (lib/crm-outbox.ts), kept until the CRM answers 200.
CREATE TABLE "CrmOutbox" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmOutbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CrmOutbox_sentAt_createdAt_idx" ON "CrmOutbox"("sentAt", "createdAt");
