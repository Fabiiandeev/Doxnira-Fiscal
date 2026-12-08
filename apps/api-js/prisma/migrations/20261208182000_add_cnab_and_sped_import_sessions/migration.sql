-- Expand-only migration: CNAB 240/400 bank config, batches, boleto bank authorization fields, and SPED import sessions

ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "nosso_numero" VARCHAR(30);
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "nosso_numero_dv" VARCHAR(4);
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "cnab_layout" VARCHAR(10) DEFAULT '240';
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "remessa_number" INTEGER;
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "bank_code" VARCHAR(10);
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "bank_protocol" VARCHAR(80);
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "bank_authorized_at" TIMESTAMP(3);
ALTER TABLE "boletos" ADD COLUMN IF NOT EXISTS "bank_rejection_reason" TEXT;

CREATE INDEX IF NOT EXISTS "boletos_company_id_nosso_numero_idx" ON "boletos"("company_id", "nosso_numero");

CREATE TABLE IF NOT EXISTS "boleto_bank_configs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "bank_code" VARCHAR(10) NOT NULL DEFAULT '001',
  "bank_name" VARCHAR(120) NOT NULL DEFAULT 'Banco do Brasil',
  "cnab_layout" VARCHAR(10) NOT NULL DEFAULT '240',
  "agency" VARCHAR(20) NOT NULL DEFAULT '0001',
  "account" VARCHAR(30) NOT NULL DEFAULT '000001',
  "account_dv" VARCHAR(4),
  "wallet" VARCHAR(10) NOT NULL DEFAULT '17',
  "agreement" VARCHAR(30),
  "beneficiary_code" VARCHAR(30),
  "next_nosso_numero" INTEGER NOT NULL DEFAULT 1,
  "next_remessa_number" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "boleto_bank_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "boleto_bank_configs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "boleto_bank_configs_company_id_key" ON "boleto_bank_configs"("company_id");

CREATE TABLE IF NOT EXISTS "cnab_batches" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "direction" VARCHAR(20) NOT NULL,
  "layout" VARCHAR(10) NOT NULL,
  "bank_code" VARCHAR(10) NOT NULL,
  "sequence_number" INTEGER NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "content" TEXT NOT NULL,
  "boletos_count" INTEGER NOT NULL DEFAULT 0,
  "processed_summary" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cnab_batches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cnab_batches_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "cnab_batches_company_id_created_at_idx" ON "cnab_batches"("company_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "cnab_batches_company_id_direction_idx" ON "cnab_batches"("company_id", "direction");

CREATE TABLE IF NOT EXISTS "sped_import_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "sped_type" VARCHAR(40) NOT NULL DEFAULT 'EFD_ICMS_IPI',
  "period_label" VARCHAR(40),
  "cnpj" VARCHAR(14),
  "original_content" TEXT NOT NULL,
  "corrected_content" TEXT,
  "total_lines" INTEGER NOT NULL DEFAULT 0,
  "cte_count" INTEGER NOT NULL DEFAULT 0,
  "divergences_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "correction_logs_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "status" VARCHAR(30) NOT NULL DEFAULT 'IMPORTED',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sped_import_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sped_import_sessions_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "sped_import_sessions_company_id_created_at_idx" ON "sped_import_sessions"("company_id", "created_at" DESC);
