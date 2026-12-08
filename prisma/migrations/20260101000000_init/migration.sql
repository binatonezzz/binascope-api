-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('pending', 'success', 'failed');

-- CreateTable
CREATE TABLE "contracts" (
    "id" TEXT NOT NULL,
    "entryId" INTEGER NOT NULL,
    "contractId" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "wasm_hash" TEXT NOT NULL,
    "registered_at_ledger" INTEGER NOT NULL,
    "updated_at_ledger" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "indexed_from_ledger" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "indexer_cursors" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "cursor" TEXT,
    "last_ledger" INTEGER NOT NULL DEFAULT 0,
    "backfill_ledger" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "indexer_cursors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "soroban_events" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "ledger" INTEGER NOT NULL,
    "ledger_closed_at" TIMESTAMP(3) NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "event_name" TEXT NOT NULL,
    "topics" JSONB NOT NULL,
    "data" JSONB NOT NULL,
    "raw_topics" TEXT[],
    "raw_value" TEXT NOT NULL,
    "in_successful_contract_call" BOOLEAN NOT NULL DEFAULT true,
    "decoded" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "soroban_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhooks" (
    "id" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "event_name" TEXT,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhooks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" TEXT NOT NULL,
    "webhook_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "response_status" INTEGER,
    "error" TEXT,
    "request_body" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered_at" TIMESTAMP(3),

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_challenges" (
    "id" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contracts_entryId_key" ON "contracts"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_contractId_key" ON "contracts"("contractId");

-- CreateIndex
CREATE INDEX "contracts_active_idx" ON "contracts"("active");

-- CreateIndex
CREATE UNIQUE INDEX "indexer_cursors_contractId_key" ON "indexer_cursors"("contractId");

-- CreateIndex
CREATE INDEX "soroban_events_contract_id_ledger_idx" ON "soroban_events"("contract_id", "ledger");

-- CreateIndex
CREATE INDEX "soroban_events_event_name_idx" ON "soroban_events"("event_name");

-- CreateIndex
CREATE INDEX "soroban_events_ledger_idx" ON "soroban_events"("ledger");

-- CreateIndex
CREATE INDEX "webhooks_contract_id_event_name_idx" ON "webhooks"("contract_id", "event_name");

-- CreateIndex
CREATE INDEX "webhooks_account_idx" ON "webhooks"("account");

-- CreateIndex
CREATE INDEX "webhook_deliveries_webhook_id_created_at_idx" ON "webhook_deliveries"("webhook_id", "created_at");

-- CreateIndex
CREATE INDEX "webhook_deliveries_status_idx" ON "webhook_deliveries"("status");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_deliveries_webhook_id_event_id_key" ON "webhook_deliveries"("webhook_id", "event_id");

-- CreateIndex
CREATE INDEX "auth_challenges_account_idx" ON "auth_challenges"("account");

-- AddForeignKey
ALTER TABLE "indexer_cursors" ADD CONSTRAINT "indexer_cursors_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "contracts"("contractId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soroban_events" ADD CONSTRAINT "soroban_events_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("contractId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("contractId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhook_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "webhooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "soroban_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
