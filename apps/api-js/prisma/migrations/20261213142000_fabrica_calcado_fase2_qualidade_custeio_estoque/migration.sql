-- Migration #43 (expand-only): Fabrica de Calcado — FASE 2
-- 2.1 Qualidade (AQL ISO 2859-1 + Gates IQC/IPC/PSI + Lab Tests)
-- 2.2 Custeio Real por Par
-- 2.3 Estoque por Par (Movimentacoes sobre shoe_model_skus)

CREATE TABLE IF NOT EXISTS "shoe_quality_inspections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "production_order_id" UUID NOT NULL,
    "gate" VARCHAR(16) NOT NULL,
    "lote_tamanho" INTEGER NOT NULL,
    "amostra_tamanho" INTEGER NOT NULL,
    "aql_nivel" DECIMAL(4,2) NOT NULL DEFAULT 2.5,
    "defeitos_criticos" INTEGER NOT NULL DEFAULT 0,
    "defeitos_maiores" INTEGER NOT NULL DEFAULT 0,
    "defeitos_menores" INTEGER NOT NULL DEFAULT 0,
    "decisao" VARCHAR(30) NOT NULL,
    "motivo" TEXT,
    "laudo_url" TEXT,
    "laudo_texto" TEXT,
    "laudo_gerado_em" TIMESTAMP(3),
    "inspector_id" VARCHAR(120) NOT NULL,
    "inspector_nome" VARCHAR(160),
    "idempotency_key" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_quality_inspections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_quality_inspections_production_order_id_fkey"
      FOREIGN KEY ("production_order_id") REFERENCES "shoe_production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_quality_inspections_idempotency_key_key"
  ON "shoe_quality_inspections"("idempotency_key");
CREATE INDEX IF NOT EXISTS "shoe_quality_inspections_company_id_production_order_id_gate_idx"
  ON "shoe_quality_inspections"("company_id", "production_order_id", "gate");
CREATE INDEX IF NOT EXISTS "shoe_quality_inspections_company_id_decisao_created_at_idx"
  ON "shoe_quality_inspections"("company_id", "decisao", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "shoe_quality_defects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "inspection_id" UUID NOT NULL,
    "par_sku_id" UUID,
    "tipo_defeito" VARCHAR(120) NOT NULL,
    "gravidade" VARCHAR(20) NOT NULL,
    "foto_url" TEXT,
    "descricao" TEXT,
    "etapa_onde_encontrado" VARCHAR(40),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_quality_defects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_quality_defects_inspection_id_fkey"
      FOREIGN KEY ("inspection_id") REFERENCES "shoe_quality_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shoe_quality_defects_par_sku_id_fkey"
      FOREIGN KEY ("par_sku_id") REFERENCES "shoe_model_skus"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shoe_quality_defects_inspection_id_idx"
  ON "shoe_quality_defects"("inspection_id");
CREATE INDEX IF NOT EXISTS "shoe_quality_defects_par_sku_id_idx"
  ON "shoe_quality_defects"("par_sku_id");

CREATE TABLE IF NOT EXISTS "shoe_lab_tests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "inspection_id" UUID NOT NULL,
    "teste" VARCHAR(30) NOT NULL,
    "subtipo" VARCHAR(40),
    "resultado_valor" DECIMAL(15,4) NOT NULL,
    "unidade" VARCHAR(30) NOT NULL,
    "limite_min" DECIMAL(15,4),
    "limite_max" DECIMAL(15,4),
    "aprovado" BOOLEAN NOT NULL,
    "observacao" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_lab_tests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_lab_tests_inspection_id_fkey"
      FOREIGN KEY ("inspection_id") REFERENCES "shoe_quality_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shoe_lab_tests_inspection_id_idx"
  ON "shoe_lab_tests"("inspection_id");
CREATE INDEX IF NOT EXISTS "shoe_lab_tests_inspection_id_teste_idx"
  ON "shoe_lab_tests"("inspection_id", "teste");

CREATE TABLE IF NOT EXISTS "shoe_costings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "production_order_id" UUID NOT NULL,
    "custo_teorico_par" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "custo_real_par" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "custo_material_real" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "custo_mao_obra" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "custo_banca" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "custo_perda_corte" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "custo_overhead" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "custo_tooling" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "desvio_par" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "desvio_pct" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "alerta_estouro" BOOLEAN NOT NULL DEFAULT false,
    "motivo_estouro" TEXT,
    "estimado" BOOLEAN NOT NULL DEFAULT false,
    "margem_alerta_pct" DECIMAL(6,2) NOT NULL DEFAULT 10,
    "overhead_pct" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "tooling_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "custo_hora_etapas_json" JSONB,
    "alertas_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_costings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_costings_production_order_id_fkey"
      FOREIGN KEY ("production_order_id") REFERENCES "shoe_production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_costings_production_order_id_key"
  ON "shoe_costings"("production_order_id");
CREATE INDEX IF NOT EXISTS "shoe_costings_company_id_alerta_estouro_idx"
  ON "shoe_costings"("company_id", "alerta_estouro");
CREATE INDEX IF NOT EXISTS "shoe_costings_company_id_updated_at_idx"
  ON "shoe_costings"("company_id", "updated_at" DESC);

CREATE TABLE IF NOT EXISTS "shoe_costing_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "costing_id" UUID NOT NULL,
    "componente" VARCHAR(20) NOT NULL,
    "descricao" VARCHAR(220) NOT NULL,
    "qtd" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "preco_unit" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_costing_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_costing_items_costing_id_fkey"
      FOREIGN KEY ("costing_id") REFERENCES "shoe_costings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shoe_costing_items_costing_id_idx"
  ON "shoe_costing_items"("costing_id");
CREATE INDEX IF NOT EXISTS "shoe_costing_items_costing_id_componente_idx"
  ON "shoe_costing_items"("costing_id", "componente");

CREATE TABLE IF NOT EXISTS "shoe_stock_moves" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "sku_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "qtd_pares" INTEGER NOT NULL,
    "talao_id" UUID,
    "pedido_id" VARCHAR(80),
    "motivo" TEXT,
    "operador_id" VARCHAR(120) NOT NULL,
    "idempotency_key" VARCHAR(160),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_stock_moves_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_stock_moves_sku_id_fkey"
      FOREIGN KEY ("sku_id") REFERENCES "shoe_model_skus"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_stock_moves_idempotency_key_key"
  ON "shoe_stock_moves"("idempotency_key");
CREATE INDEX IF NOT EXISTS "shoe_stock_moves_company_id_sku_id_created_at_idx"
  ON "shoe_stock_moves"("company_id", "sku_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "shoe_stock_moves_company_id_tipo_idx"
  ON "shoe_stock_moves"("company_id", "tipo");
CREATE INDEX IF NOT EXISTS "shoe_stock_moves_company_id_talao_id_idx"
  ON "shoe_stock_moves"("company_id", "talao_id");
