-- Migration #44 (expand-only): Fabrica de Calcado — FASE 3
-- 3.1 Representante + Catalogo Digital
-- 3.2 Marketplace 5 Canais + NF em Lote + Devolucao

CREATE TABLE IF NOT EXISTS "shoe_sales_reps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "nome" VARCHAR(180) NOT NULL,
    "regiao" VARCHAR(120),
    "telefone" VARCHAR(30) NOT NULL,
    "email" VARCHAR(180) NOT NULL,
    "comissao_pct" DECIMAL(5,2) NOT NULL DEFAULT 5,
    "meta_pares_mensal" INTEGER NOT NULL DEFAULT 0,
    "meta_valor_mensal" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_sales_reps_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_sales_reps_company_id_email_key"
  ON "shoe_sales_reps"("company_id", "email");
CREATE INDEX IF NOT EXISTS "shoe_sales_reps_company_id_ativo_idx"
  ON "shoe_sales_reps"("company_id", "ativo");

CREATE TABLE IF NOT EXISTS "shoe_rep_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "rep_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "model_id" UUID,
    "status" VARCHAR(30) NOT NULL DEFAULT 'RASCUNHO',
    "total_pares" INTEGER NOT NULL,
    "total_valor" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "pronta_entrega" BOOLEAN NOT NULL DEFAULT false,
    "grade_furada" BOOLEAN NOT NULL DEFAULT false,
    "posicao_financeira_snapshot" JSONB,
    "motivo_aprovacao" TEXT,
    "motivo_rejeicao" TEXT,
    "aprovador_id" VARCHAR(120),
    "talao_id" UUID,
    "offline_id" VARCHAR(160),
    "idempotency_key" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_rep_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_rep_orders_rep_id_fkey"
      FOREIGN KEY ("rep_id") REFERENCES "shoe_sales_reps"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "shoe_rep_orders_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_rep_orders_offline_id_key"
  ON "shoe_rep_orders"("offline_id");
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_rep_orders_idempotency_key_key"
  ON "shoe_rep_orders"("idempotency_key");
CREATE INDEX IF NOT EXISTS "shoe_rep_orders_company_id_rep_id_status_idx"
  ON "shoe_rep_orders"("company_id", "rep_id", "status");
CREATE INDEX IF NOT EXISTS "shoe_rep_orders_company_id_cliente_id_idx"
  ON "shoe_rep_orders"("company_id", "cliente_id");
CREATE INDEX IF NOT EXISTS "shoe_rep_orders_company_id_created_at_idx"
  ON "shoe_rep_orders"("company_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "shoe_rep_order_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "sku_id" UUID NOT NULL,
    "numeracao" INTEGER NOT NULL,
    "qtd_pares" INTEGER NOT NULL,
    "preco_par" DECIMAL(15,2) NOT NULL,
    "total_item" DECIMAL(15,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_rep_order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_rep_order_items_order_id_fkey"
      FOREIGN KEY ("order_id") REFERENCES "shoe_rep_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shoe_rep_order_items_sku_id_fkey"
      FOREIGN KEY ("sku_id") REFERENCES "shoe_model_skus"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shoe_rep_order_items_order_id_idx"
  ON "shoe_rep_order_items"("order_id");
CREATE INDEX IF NOT EXISTS "shoe_rep_order_items_sku_id_idx"
  ON "shoe_rep_order_items"("sku_id");

CREATE TABLE IF NOT EXISTS "shoe_catalog_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "modelo_id" UUID NOT NULL,
    "foto_url" TEXT NOT NULL,
    "destaque" BOOLEAN NOT NULL DEFAULT false,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_catalog_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_catalog_items_modelo_id_fkey"
      FOREIGN KEY ("modelo_id") REFERENCES "shoe_models"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_catalog_items_company_id_modelo_id_key"
  ON "shoe_catalog_items"("company_id", "modelo_id");
CREATE INDEX IF NOT EXISTS "shoe_catalog_items_company_id_ativo_ordem_idx"
  ON "shoe_catalog_items"("company_id", "ativo", "ordem");

CREATE TABLE IF NOT EXISTS "shoe_marketplace_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "canal" VARCHAR(20) NOT NULL,
    "pedido_externo_id" VARCHAR(120) NOT NULL,
    "cliente_nome" VARCHAR(180) NOT NULL,
    "cliente_doc" VARCHAR(30),
    "endereco" TEXT,
    "status" VARCHAR(30) NOT NULL DEFAULT 'NOVO',
    "grade_furada" BOOLEAN NOT NULL DEFAULT false,
    "alerta_grade_json" JSONB,
    "total_pares" INTEGER NOT NULL DEFAULT 0,
    "frete" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "desconto" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "nf_id" UUID,
    "receivable_id" UUID,
    "idempotency_key" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_marketplace_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_marketplace_orders_idempotency_key_key"
  ON "shoe_marketplace_orders"("idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_marketplace_orders_company_id_canal_pedido_externo_id_key"
  ON "shoe_marketplace_orders"("company_id", "canal", "pedido_externo_id");
CREATE INDEX IF NOT EXISTS "shoe_marketplace_orders_company_id_canal_status_idx"
  ON "shoe_marketplace_orders"("company_id", "canal", "status");
CREATE INDEX IF NOT EXISTS "shoe_marketplace_orders_company_id_created_at_idx"
  ON "shoe_marketplace_orders"("company_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "shoe_marketplace_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "sku_id" UUID NOT NULL,
    "numeracao" INTEGER NOT NULL,
    "qtd_pares" INTEGER NOT NULL,
    "preco_par" DECIMAL(15,2) NOT NULL,
    "total_item" DECIMAL(15,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_marketplace_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_marketplace_items_order_id_fkey"
      FOREIGN KEY ("order_id") REFERENCES "shoe_marketplace_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shoe_marketplace_items_sku_id_fkey"
      FOREIGN KEY ("sku_id") REFERENCES "shoe_model_skus"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shoe_marketplace_items_order_id_idx"
  ON "shoe_marketplace_items"("order_id");
CREATE INDEX IF NOT EXISTS "shoe_marketplace_items_sku_id_idx"
  ON "shoe_marketplace_items"("sku_id");

CREATE TABLE IF NOT EXISTS "shoe_marketplace_returns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "sku_id" UUID NOT NULL,
    "qtd_pares" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "etiqueta_url" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'SOLICITADA',
    "estorno_valor" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "aprovado_em" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_marketplace_returns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_marketplace_returns_order_id_fkey"
      FOREIGN KEY ("order_id") REFERENCES "shoe_marketplace_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shoe_marketplace_returns_sku_id_fkey"
      FOREIGN KEY ("sku_id") REFERENCES "shoe_model_skus"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shoe_marketplace_returns_company_id_order_id_idx"
  ON "shoe_marketplace_returns"("company_id", "order_id");
CREATE INDEX IF NOT EXISTS "shoe_marketplace_returns_company_id_status_idx"
  ON "shoe_marketplace_returns"("company_id", "status");
