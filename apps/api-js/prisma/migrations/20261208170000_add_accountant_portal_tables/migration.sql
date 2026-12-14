-- Expand-only migration: add accountant portal tables and columns

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'CompanyLinkStatus' AND e.enumlabel = 'REVOKED'
  ) THEN
    ALTER TYPE "CompanyLinkStatus" ADD VALUE 'REVOKED';
  END IF;
END
$$;

ALTER TABLE "accountant_offices"
  ADD COLUMN IF NOT EXISTS "crc" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "responsible_name" VARCHAR(180);

ALTER TABLE "accountant_company_links"
  ADD COLUMN IF NOT EXISTS "permissions" JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS "revoked_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "accountant_invitations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "office_id" UUID,
  "office_name" VARCHAR(255) NOT NULL,
  "office_cnpj" VARCHAR(14) NOT NULL,
  "email" VARCHAR(180) NOT NULL,
  "token" VARCHAR(120) NOT NULL,
  "permissions" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "accepted_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accountant_invitations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "accountant_invitations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "accountant_invitations_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "accountant_offices"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "accountant_invitations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "accountant_invitations_token_key" ON "accountant_invitations"("token");
CREATE INDEX IF NOT EXISTS "accountant_invitations_company_id_status_idx" ON "accountant_invitations"("company_id", "status");
CREATE INDEX IF NOT EXISTS "accountant_invitations_office_cnpj_idx" ON "accountant_invitations"("office_cnpj");

CREATE TABLE IF NOT EXISTS "accountant_monthly_checklists" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "period_year" INTEGER NOT NULL,
  "period_month" INTEGER NOT NULL,
  "sped_generated" BOOLEAN NOT NULL DEFAULT false,
  "das_checked" BOOLEAN NOT NULL DEFAULT false,
  "payroll_sent" BOOLEAN NOT NULL DEFAULT false,
  "docs_received" BOOLEAN NOT NULL DEFAULT false,
  "month_closed" BOOLEAN NOT NULL DEFAULT false,
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accountant_monthly_checklists_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "accountant_monthly_checklists_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "accountant_monthly_checklists_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "accountant_monthly_checklists_company_id_period_year_period_month_key"
  ON "accountant_monthly_checklists"("company_id", "period_year", "period_month");
CREATE INDEX IF NOT EXISTS "accountant_monthly_checklists_company_id_period_year_period_month_idx"
  ON "accountant_monthly_checklists"("company_id", "period_year", "period_month");

CREATE TABLE IF NOT EXISTS "accountant_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "office_id" UUID NOT NULL,
  "sender_user_id" UUID NOT NULL,
  "sender_role" VARCHAR(20) NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accountant_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "accountant_messages_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "accountant_messages_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "accountant_offices"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "accountant_messages_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "accountant_messages_company_id_office_id_created_at_idx"
  ON "accountant_messages"("company_id", "office_id", "created_at" ASC);

CREATE TABLE IF NOT EXISTS "accountant_download_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "office_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "user_name" VARCHAR(180) NOT NULL,
  "resource_type" VARCHAR(60) NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "ip_address" VARCHAR(64),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accountant_download_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "accountant_download_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "accountant_download_logs_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "accountant_offices"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "accountant_download_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "accountant_download_logs_company_id_created_at_idx"
  ON "accountant_download_logs"("company_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "accountant_download_logs_office_id_created_at_idx"
  ON "accountant_download_logs"("office_id", "created_at" DESC);
