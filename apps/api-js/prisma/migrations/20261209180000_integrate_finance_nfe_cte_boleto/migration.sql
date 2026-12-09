-- Expand-only migration: Integrate Payables, Receivables, Boletos with NF-e, NFC-e and CT-e

-- 1. Payables: make nfe_entry_id nullable and add CT-e / Manual / Payment / Cancel fields
ALTER TABLE "payables" ALTER COLUMN "nfe_entry_id" DROP NOT NULL;
ALTER TABLE "payables" ALTER COLUMN "installment_number" SET DEFAULT '1/1';
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "cte_entry_id" UUID;
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "cte_number" VARCHAR(30);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "cte_key" VARCHAR(44);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "description" VARCHAR(255);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "category" VARCHAR(60) DEFAULT 'Outros';
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "cost_center" VARCHAR(80);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "bank_account" VARCHAR(120);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "receipt_url" VARCHAR(500);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "canceled_at" TIMESTAMP(3);
ALTER TABLE "payables" ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;

CREATE INDEX IF NOT EXISTS "payables_company_id_status_idx" ON "payables"("company_id", "status");
CREATE INDEX IF NOT EXISTS "payables_cte_entry_id_idx" ON "payables"("cte_entry_id");

-- 2. Receivables: add NF-e/CT-e metadata, source, partial payment, webhook flag, cancel fields
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "nfe_number" VARCHAR(30);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "nfe_key" VARCHAR(44);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "cte_entry_id" UUID;
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "cte_number" VARCHAR(30);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "cte_key" VARCHAR(44);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "source" VARCHAR(40) NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "payment_method" VARCHAR(60);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "paid_amount" DECIMAL(15, 2) NOT NULL DEFAULT 0;
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "bank_account" VARCHAR(120);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "receipt_url" VARCHAR(500);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "settled_via_webhook" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "canceled_at" TIMESTAMP(3);
ALTER TABLE "receivables" ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;

CREATE INDEX IF NOT EXISTS "receivables_cte_entry_id_idx" ON "receivables"("cte_entry_id");

-- 3. Boletos: add optional CT-e link
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "cte_entry_id" UUID;
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "cte_number" VARCHAR(30);

CREATE INDEX IF NOT EXISTS "boletos_company_id_cte_entry_id_idx" ON "boletos"("company_id", "cte_entry_id");
