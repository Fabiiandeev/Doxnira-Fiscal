-- Expand-only migration #40: Fase 2 (NFS-e, Purchase/Sales Orders, Automation, Marketplaces, CompanyUserRoles)

CREATE TABLE IF NOT EXISTS "nfse_configs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "municipality_code" VARCHAR(10),
  "municipality_name" VARCHAR(120),
  "uf" VARCHAR(2),
  "provider" VARCHAR(60) NOT NULL DEFAULT 'PADRAO_NACIONAL_ADN',
  "mode" VARCHAR(20) NOT NULL DEFAULT 'MOCK',
  "default_iss_rate" DECIMAL(5,2) NOT NULL DEFAULT 5,
  "default_item_list" VARCHAR(20),
  "rps_series" VARCHAR(10) NOT NULL DEFAULT 'RPS',
  "next_rps_number" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "nfse_configs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "nfse_configs_company_id_key" ON "nfse_configs"("company_id");

CREATE TABLE IF NOT EXISTS "nfse_documents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "number" VARCHAR(30) NOT NULL,
  "rps_number" VARCHAR(30),
  "verification_code" VARCHAR(60),
  "protocol" VARCHAR(80),
  "provider" VARCHAR(60) NOT NULL DEFAULT 'PADRAO_NACIONAL_ADN',
  "mode" VARCHAR(20) NOT NULL DEFAULT 'MOCK',
  "municipality_code" VARCHAR(10),
  "municipality_name" VARCHAR(120),
  "uf" VARCHAR(2),
  "client_id" UUID,
  "taker_name" VARCHAR(255) NOT NULL,
  "taker_document" VARCHAR(20),
  "taker_email" VARCHAR(180),
  "service_code" VARCHAR(20),
  "service_description" TEXT NOT NULL,
  "service_amount" DECIMAL(15,2) NOT NULL,
  "iss_rate" DECIMAL(5,2) NOT NULL DEFAULT 5,
  "iss_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "net_amount" DECIMAL(15,2) NOT NULL,
  "due_date" TIMESTAMP(3),
  "status" VARCHAR(30) NOT NULL DEFAULT 'AUTHORIZED',
  "receivable_id" UUID,
  "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "canceled_at" TIMESTAMP(3),
  "cancel_reason" TEXT,
  "xml_content" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "nfse_documents_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "nfse_documents_company_id_status_idx" ON "nfse_documents"("company_id", "status");
CREATE INDEX IF NOT EXISTS "nfse_documents_company_id_issued_at_idx" ON "nfse_documents"("company_id", "issued_at" DESC);

CREATE TABLE IF NOT EXISTS "purchase_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "number" VARCHAR(30) NOT NULL,
  "supplier_id" UUID,
  "supplier_name" VARCHAR(255) NOT NULL,
  "supplier_cnpj" VARCHAR(20),
  "items_json" JSONB NOT NULL,
  "total_amount" DECIMAL(15,2) NOT NULL,
  "due_date" TIMESTAMP(3),
  "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  "payable_id" UUID,
  "nfe_entry_id" UUID,
  "notes" TEXT,
  "received_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "purchase_orders_company_id_status_idx" ON "purchase_orders"("company_id", "status");
CREATE INDEX IF NOT EXISTS "purchase_orders_company_id_created_at_idx" ON "purchase_orders"("company_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "sales_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "number" VARCHAR(30) NOT NULL,
  "channel" VARCHAR(40) NOT NULL DEFAULT 'DIRECT',
  "external_id" VARCHAR(120),
  "client_id" UUID,
  "client_name" VARCHAR(255) NOT NULL,
  "client_doc" VARCHAR(20),
  "seller_user_id" UUID,
  "items_json" JSONB NOT NULL,
  "subtotal" DECIMAL(15,2) NOT NULL,
  "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(15,2) NOT NULL,
  "payment_method" VARCHAR(40) NOT NULL DEFAULT 'BOLETO',
  "due_date" TIMESTAMP(3),
  "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  "nfe_document_id" UUID,
  "receivable_id" UUID,
  "boleto_id" UUID,
  "stock_deducted" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sales_orders_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "sales_orders_company_id_status_idx" ON "sales_orders"("company_id", "status");
CREATE INDEX IF NOT EXISTS "sales_orders_company_id_channel_idx" ON "sales_orders"("company_id", "channel");
CREATE INDEX IF NOT EXISTS "sales_orders_company_id_created_at_idx" ON "sales_orders"("company_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "automation_rules" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "rule_type" VARCHAR(50) NOT NULL,
  "name" VARCHAR(140) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "threshold_number" INTEGER,
  "channel" VARCHAR(40) NOT NULL DEFAULT 'INTERNAL_ALERT',
  "last_run_at" TIMESTAMP(3),
  "last_alerts_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "automation_rules_company_id_rule_type_key" ON "automation_rules"("company_id", "rule_type");
CREATE INDEX IF NOT EXISTS "automation_rules_company_id_idx" ON "automation_rules"("company_id");

CREATE TABLE IF NOT EXISTS "marketplace_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "provider" VARCHAR(40) NOT NULL,
  "mode" VARCHAR(20) NOT NULL DEFAULT 'DEMO',
  "shop_name" VARCHAR(160) NOT NULL,
  "seller_id" VARCHAR(80),
  "status" VARCHAR(30) NOT NULL DEFAULT 'CONNECTED',
  "last_sync_at" TIMESTAMP(3),
  "synced_items" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_accounts_company_id_provider_key" ON "marketplace_accounts"("company_id", "provider");
CREATE INDEX IF NOT EXISTS "marketplace_accounts_company_id_idx" ON "marketplace_accounts"("company_id");

CREATE TABLE IF NOT EXISTS "marketplace_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "provider" VARCHAR(40) NOT NULL,
  "external_order_id" VARCHAR(120) NOT NULL,
  "buyer_name" VARCHAR(255) NOT NULL,
  "buyer_doc" VARCHAR(20),
  "total_amount" DECIMAL(15,2) NOT NULL,
  "items_json" JSONB NOT NULL,
  "status" VARCHAR(30) NOT NULL DEFAULT 'IMPORTED',
  "sales_order_id" UUID,
  "receivable_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_orders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_orders_company_id_provider_external_order_id_key" ON "marketplace_orders"("company_id", "provider", "external_order_id");
CREATE INDEX IF NOT EXISTS "marketplace_orders_company_id_provider_idx" ON "marketplace_orders"("company_id", "provider");

CREATE TABLE IF NOT EXISTS "marketplace_sync_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "provider" VARCHAR(40) NOT NULL,
  "sync_type" VARCHAR(40) NOT NULL,
  "status" VARCHAR(30) NOT NULL DEFAULT 'SUCCESS',
  "items_affected" INTEGER NOT NULL DEFAULT 0,
  "message" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_sync_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "marketplace_sync_logs_company_id_created_at_idx" ON "marketplace_sync_logs"("company_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "company_user_roles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role" VARCHAR(30) NOT NULL DEFAULT 'OPERADOR',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_user_roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "company_user_roles_company_id_user_id_key" ON "company_user_roles"("company_id", "user_id");
CREATE INDEX IF NOT EXISTS "company_user_roles_company_id_role_idx" ON "company_user_roles"("company_id", "role");
CREATE INDEX IF NOT EXISTS "company_user_roles_user_id_idx" ON "company_user_roles"("user_id");
