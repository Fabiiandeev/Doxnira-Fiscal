-- Expand-only migration: add boletos, boleto_events, receivables, and webhook_logs

CREATE TABLE IF NOT EXISTS "boletos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "provider_id" VARCHAR(120),
  "nfe_document_id" UUID,
  "nfe_number" VARCHAR(30),
  "order_id" VARCHAR(80),
  "client_id" UUID,
  "client_name" VARCHAR(255) NOT NULL,
  "client_document" VARCHAR(20),
  "client_email" VARCHAR(180),
  "amount" DECIMAL(15, 2) NOT NULL,
  "due_date" TIMESTAMP(3) NOT NULL,
  "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "barcode" VARCHAR(60),
  "digitable_line" VARCHAR(80),
  "pix_copy_paste" TEXT,
  "pdf_url" VARCHAR(500),
  "status" VARCHAR(30) NOT NULL DEFAULT 'AGUARDANDO_EMISSAO',
  "sent_at" TIMESTAMP(3),
  "sent_channel" VARCHAR(40),
  "paid_at" TIMESTAMP(3),
  "paid_amount" DECIMAL(15, 2),
  "settled_at" TIMESTAMP(3),
  "settlement_method" VARCHAR(60),
  "cancel_reason" TEXT,
  "canceled_by" VARCHAR(160),
  "failure_reason" TEXT,
  "interest_rate" DECIMAL(8, 4),
  "fine_rate" DECIMAL(8, 4),
  "instructions" TEXT,
  "installment_number" INTEGER NOT NULL DEFAULT 1,
  "total_installments" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "boletos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "boletos_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "boletos_company_id_status_idx" ON "boletos"("company_id", "status");
CREATE INDEX IF NOT EXISTS "boletos_company_id_due_date_idx" ON "boletos"("company_id", "due_date");
CREATE INDEX IF NOT EXISTS "boletos_company_id_nfe_document_id_idx" ON "boletos"("company_id", "nfe_document_id");
CREATE INDEX IF NOT EXISTS "boletos_company_id_created_at_idx" ON "boletos"("company_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "boletos_provider_id_idx" ON "boletos"("provider_id");

CREATE TABLE IF NOT EXISTS "boleto_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "boleto_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "event_type" VARCHAR(60) NOT NULL,
  "description" TEXT NOT NULL,
  "actor" VARCHAR(160),
  "channel" VARCHAR(40),
  "reason" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "boleto_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "boleto_events_boleto_id_fkey" FOREIGN KEY ("boleto_id") REFERENCES "boletos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "boleto_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "boleto_events_boleto_id_created_at_idx" ON "boleto_events"("boleto_id", "created_at" ASC);
CREATE INDEX IF NOT EXISTS "boleto_events_company_id_created_at_idx" ON "boleto_events"("company_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "receivables" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "boleto_id" UUID,
  "nfe_document_id" UUID,
  "order_id" VARCHAR(80),
  "client_id" UUID,
  "client_name" VARCHAR(255) NOT NULL,
  "description" VARCHAR(255) NOT NULL,
  "amount" DECIMAL(15, 2) NOT NULL,
  "due_date" TIMESTAMP(3) NOT NULL,
  "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  "settled_at" TIMESTAMP(3),
  "settlement_method" VARCHAR(60),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "receivables_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "receivables_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "receivables_boleto_id_fkey" FOREIGN KEY ("boleto_id") REFERENCES "boletos"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "receivables_company_id_status_idx" ON "receivables"("company_id", "status");
CREATE INDEX IF NOT EXISTS "receivables_company_id_due_date_idx" ON "receivables"("company_id", "due_date");
CREATE INDEX IF NOT EXISTS "receivables_boleto_id_idx" ON "receivables"("boleto_id");
CREATE INDEX IF NOT EXISTS "receivables_nfe_document_id_idx" ON "receivables"("nfe_document_id");

CREATE TABLE IF NOT EXISTS "webhook_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID,
  "provider" VARCHAR(60) NOT NULL DEFAULT 'boleto_gateway',
  "event_id" VARCHAR(160) NOT NULL,
  "event_type" VARCHAR(80) NOT NULL,
  "boleto_id" UUID,
  "payload" JSONB NOT NULL,
  "signature_valid" BOOLEAN NOT NULL DEFAULT true,
  "status" VARCHAR(30) NOT NULL DEFAULT 'PROCESSED',
  "error_message" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhook_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "webhook_logs_event_id_key" ON "webhook_logs"("event_id");
CREATE INDEX IF NOT EXISTS "webhook_logs_company_id_created_at_idx" ON "webhook_logs"("company_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "webhook_logs_boleto_id_idx" ON "webhook_logs"("boleto_id");
CREATE INDEX IF NOT EXISTS "webhook_logs_event_type_idx" ON "webhook_logs"("event_type");
