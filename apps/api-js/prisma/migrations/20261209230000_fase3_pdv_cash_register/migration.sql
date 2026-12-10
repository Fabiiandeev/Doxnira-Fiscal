-- Expand-only migration #41: Fase 3 (PDV Dedicated Cash Register & Sales)

CREATE TABLE IF NOT EXISTS "pdv_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "opened_by_user_id" UUID,
  "opened_by_name" VARCHAR(160),
  "closed_by_user_id" UUID,
  "closed_by_name" VARCHAR(160),
  "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  "opening_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "closing_amount" DECIMAL(15,2),
  "expected_amount" DECIMAL(15,2),
  "totals_by_method_json" JSONB,
  "sales_count" INTEGER NOT NULL DEFAULT 0,
  "total_sales_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pdv_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "pdv_sessions_company_id_status_idx" ON "pdv_sessions"("company_id", "status");
CREATE INDEX IF NOT EXISTS "pdv_sessions_company_id_opened_at_idx" ON "pdv_sessions"("company_id", "opened_at" DESC);

CREATE TABLE IF NOT EXISTS "pdv_sales" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "number" VARCHAR(30) NOT NULL,
  "client_id" UUID,
  "client_name" VARCHAR(255) NOT NULL DEFAULT 'Consumidor Final',
  "client_document" VARCHAR(20),
  "items_json" JSONB NOT NULL,
  "subtotal" DECIMAL(15,2) NOT NULL,
  "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(15,2) NOT NULL,
  "payment_method" VARCHAR(40) NOT NULL,
  "paid_amount" DECIMAL(15,2) NOT NULL,
  "change_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "nfce_document_id" UUID,
  "nfce_number" VARCHAR(30),
  "nfce_key" VARCHAR(44),
  "nfce_protocol" VARCHAR(80),
  "receivable_id" UUID,
  "boleto_id" UUID,
  "pix_copy_paste" TEXT,
  "stock_deducted" BOOLEAN NOT NULL DEFAULT true,
  "allow_negative_stock" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pdv_sales_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "pdv_sales_company_id_session_id_idx" ON "pdv_sales"("company_id", "session_id");
CREATE INDEX IF NOT EXISTS "pdv_sales_company_id_created_at_idx" ON "pdv_sales"("company_id", "created_at" DESC);
