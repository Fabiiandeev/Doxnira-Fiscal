-- Expand-only migration #42: Fabrica de Calcado - Fase 1 Core

CREATE TABLE IF NOT EXISTS "shoe_models" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "nome_modelo" VARCHAR(180) NOT NULL,
  "cor_nome" VARCHAR(80) NOT NULL,
  "cor_pantone" VARCHAR(40) NOT NULL,
  "tolerancia_delta_e" DECIMAL(4,2) NOT NULL DEFAULT 1.5,
  "forma_id" VARCHAR(80) NOT NULL,
  "base_tamanho" INTEGER NOT NULL DEFAULT 42,
  "grade_inicio" INTEGER NOT NULL,
  "grade_fim" INTEGER NOT NULL,
  "construcao" VARCHAR(60) NOT NULL DEFAULT 'Cimentada/Strobel',
  "golden_sample_foto" TEXT,
  "complexidade_banca" VARCHAR(20) NOT NULL DEFAULT 'medio',
  "lead_time_corte_dias" INTEGER NOT NULL DEFAULT 1,
  "lead_time_pesponto_dias" INTEGER NOT NULL DEFAULT 3,
  "lead_time_montagem_dias" INTEGER NOT NULL DEFAULT 2,
  "lead_time_acabamento_dias" INTEGER NOT NULL DEFAULT 1,
  "detector_metal_obrig" BOOLEAN NOT NULL DEFAULT false,
  "preco_venda_sugerido" DECIMAL(15,2),
  "status" VARCHAR(20) NOT NULL DEFAULT 'Ativo',
  "current_tech_version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_models_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "shoe_models_company_id_status_idx" ON "shoe_models"("company_id", "status");
CREATE INDEX IF NOT EXISTS "shoe_models_company_id_nome_modelo_idx" ON "shoe_models"("company_id", "nome_modelo");

CREATE TABLE IF NOT EXISTS "shoe_model_skus" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "model_id" UUID NOT NULL,
  "sku" VARCHAR(80) NOT NULL,
  "tamanho" INTEGER NOT NULL,
  "linha" VARCHAR(20) NOT NULL DEFAULT 'PRIMEIRA',
  "barcode" VARCHAR(60),
  "etiqueta" VARCHAR(120),
  "preco_venda" DECIMAL(15,2),
  "saldo_pares" INTEGER NOT NULL DEFAULT 0,
  "reservado" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_model_skus_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_model_skus_company_id_sku_key" ON "shoe_model_skus"("company_id", "sku");
CREATE INDEX IF NOT EXISTS "shoe_model_skus_company_id_model_id_idx" ON "shoe_model_skus"("company_id", "model_id");
CREATE INDEX IF NOT EXISTS "shoe_model_skus_model_id_tamanho_linha_idx" ON "shoe_model_skus"("model_id", "tamanho", "linha");

CREATE TABLE IF NOT EXISTS "shoe_tech_specs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "model_id" UUID NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "frozen" BOOLEAN NOT NULL DEFAULT false,
  "desenhos_json" JSONB NOT NULL,
  "bom_summary_ref" VARCHAR(120),
  "cores_pantone_json" JSONB NOT NULL,
  "medidas_json" JSONB NOT NULL,
  "construcao_detalhe" TEXT NOT NULL,
  "montagem_json" JSONB NOT NULL,
  "logo_json" JSONB NOT NULL,
  "grading_json" JSONB NOT NULL,
  "embalagem_json" JSONB NOT NULL,
  "testes_json" JSONB NOT NULL,
  "changed_by" VARCHAR(160),
  "change_note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_tech_specs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_tech_specs_model_id_version_key" ON "shoe_tech_specs"("model_id", "version");
CREATE INDEX IF NOT EXISTS "shoe_tech_specs_company_id_model_id_idx" ON "shoe_tech_specs"("company_id", "model_id");

CREATE TABLE IF NOT EXISTS "shoe_boms" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "model_id" UUID NOT NULL,
  "ficha_versao" INTEGER NOT NULL DEFAULT 1,
  "status" VARCHAR(20) NOT NULL DEFAULT 'INCOMPLETA',
  "observacoes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_boms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_boms_model_id_ficha_versao_key" ON "shoe_boms"("model_id", "ficha_versao");
CREATE INDEX IF NOT EXISTS "shoe_boms_company_id_model_id_idx" ON "shoe_boms"("company_id", "model_id");

CREATE TABLE IF NOT EXISTS "shoe_bom_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "bom_id" UUID NOT NULL,
  "material" VARCHAR(180) NOT NULL,
  "categoria_insumo" VARCHAR(40) NOT NULL DEFAULT 'geral',
  "espessura_gramatura" VARCHAR(80),
  "cor_pantone" VARCHAR(40),
  "fornecedor_id" UUID,
  "unidade_canonica" VARCHAR(30) NOT NULL,
  "consumo_por_par_base" DECIMAL(12,4) NOT NULL,
  "consumo_por_tamanho_json" JSONB NOT NULL,
  "perda_pct" DECIMAL(6,2) NOT NULL,
  "custo_unitario" DECIMAL(15,4) NOT NULL DEFAULT 0,
  "material_substituto" VARCHAR(180),
  "equivalencia_insumo_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_bom_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "shoe_bom_items_bom_id_idx" ON "shoe_bom_items"("bom_id");
CREATE INDEX IF NOT EXISTS "shoe_bom_items_company_id_categoria_insumo_idx" ON "shoe_bom_items"("company_id", "categoria_insumo");

CREATE TABLE IF NOT EXISTS "shoe_material_stocks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "material_name" VARCHAR(180) NOT NULL,
  "categoria" VARCHAR(40) NOT NULL DEFAULT 'sola',
  "tamanho" INTEGER,
  "unidade" VARCHAR(30) NOT NULL DEFAULT 'par',
  "saldo" DECIMAL(15,4) NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_material_stocks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "shoe_material_stocks_company_id_categoria_tamanho_idx" ON "shoe_material_stocks"("company_id", "categoria", "tamanho");

CREATE TABLE IF NOT EXISTS "shoe_production_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "talao_numero" VARCHAR(40) NOT NULL,
  "ciclo_pbc" VARCHAR(40),
  "pedido_id" VARCHAR(80),
  "model_id" UUID NOT NULL,
  "modelo_nome_snapshot" VARCHAR(180) NOT NULL,
  "cor_snapshot" VARCHAR(80) NOT NULL,
  "ficha_versao_congelada" INTEGER NOT NULL,
  "foto_modelo_snapshot" TEXT,
  "qtd_total_pares" INTEGER NOT NULL,
  "qtd_por_numeracao_json" JSONB NOT NULL,
  "talao_auxiliar_aviamento" TEXT,
  "quantidade_formas" INTEGER NOT NULL DEFAULT 0,
  "qr_kits_json" JSONB NOT NULL,
  "status_pcp" VARCHAR(30) NOT NULL DEFAULT 'Programado',
  "gargalo_sugerido" VARCHAR(60),
  "sequencia_confirmada" BOOLEAN NOT NULL DEFAULT false,
  "corte_liberado_tamanhos" JSONB,
  "corte_bloqueado_tamanhos" JSONB,
  "excecao_grade_minima" BOOLEAN NOT NULL DEFAULT false,
  "excecao_aprovador" VARCHAR(160),
  "excecao_motivo" TEXT,
  "cortados" INTEGER NOT NULL DEFAULT 0,
  "na_banca" INTEGER NOT NULL DEFAULT 0,
  "retornados" INTEGER NOT NULL DEFAULT 0,
  "montados" INTEGER NOT NULL DEFAULT 0,
  "acabados" INTEGER NOT NULL DEFAULT 0,
  "expedidos" INTEGER NOT NULL DEFAULT 0,
  "data_prevista_entrega" TIMESTAMP(3),
  "custo_teorico_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_production_orders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_production_orders_company_id_talao_numero_key" ON "shoe_production_orders"("company_id", "talao_numero");
CREATE INDEX IF NOT EXISTS "shoe_production_orders_company_id_status_pcp_idx" ON "shoe_production_orders"("company_id", "status_pcp");
CREATE INDEX IF NOT EXISTS "shoe_production_orders_company_id_model_id_idx" ON "shoe_production_orders"("company_id", "model_id");

CREATE TABLE IF NOT EXISTS "shoe_workshops" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "nome" VARCHAR(180) NOT NULL,
  "cnpj" VARCHAR(20),
  "telefone" VARCHAR(30) NOT NULL,
  "contato" VARCHAR(120),
  "endereco" VARCHAR(255) NOT NULL,
  "modelos_atendidos_json" JSONB NOT NULL,
  "precos_complexidade_json" JSONB NOT NULL,
  "prazo_dias" INTEGER NOT NULL DEFAULT 5,
  "forma_pagamento" VARCHAR(30) NOT NULL DEFAULT 'Pix',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_workshops_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "shoe_workshops_company_id_active_idx" ON "shoe_workshops"("company_id", "active");

CREATE TABLE IF NOT EXISTS "shoe_workshop_dispatches" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "remessa_numero" VARCHAR(40) NOT NULL,
  "talao_id" UUID NOT NULL,
  "banca_id" UUID NOT NULL,
  "complexidade" VARCHAR(20) NOT NULL DEFAULT 'medio',
  "preco_por_par" DECIMAL(15,2) NOT NULL,
  "kits_enviados_json" JSONB NOT NULL,
  "total_enviado" INTEGER NOT NULL,
  "material_enviado_json" JSONB,
  "etiquetas_json" JSONB NOT NULL,
  "cfop_remessa" VARCHAR(10),
  "cfop_retorno" VARCHAR(10),
  "comprovante_gerado" BOOLEAN NOT NULL DEFAULT false,
  "recebimento_confirmado_em" TIMESTAMP(3),
  "ocorrencia_recebimento" TEXT,
  "data_envio" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "data_retorno_prevista" TIMESTAMP(3) NOT NULL,
  "pares_retornados_json" JSONB,
  "total_retornado" INTEGER NOT NULL DEFAULT 0,
  "aprovados" INTEGER NOT NULL DEFAULT 0,
  "retrabalho" INTEGER NOT NULL DEFAULT 0,
  "reprovados" INTEGER NOT NULL DEFAULT 0,
  "perda" INTEGER NOT NULL DEFAULT 0,
  "motivos_defeito_json" JSONB,
  "qc_concluido" BOOLEAN NOT NULL DEFAULT false,
  "saldo_banca" INTEGER NOT NULL,
  "valor_a_pagar" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "payable_id" UUID,
  "status" VARCHAR(30) NOT NULL DEFAULT 'RASCUNHO',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_workshop_dispatches_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shoe_workshop_dispatches_company_id_remessa_numero_key" ON "shoe_workshop_dispatches"("company_id", "remessa_numero");
CREATE INDEX IF NOT EXISTS "shoe_workshop_dispatches_company_id_talao_id_idx" ON "shoe_workshop_dispatches"("company_id", "talao_id");
CREATE INDEX IF NOT EXISTS "shoe_workshop_dispatches_company_id_banca_id_idx" ON "shoe_workshop_dispatches"("company_id", "banca_id");
CREATE INDEX IF NOT EXISTS "shoe_workshop_dispatches_company_id_status_idx" ON "shoe_workshop_dispatches"("company_id", "status");

CREATE TABLE IF NOT EXISTS "shoe_stage_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "talao_id" UUID NOT NULL,
  "etapa" VARCHAR(30) NOT NULL,
  "operador_id" VARCHAR(120) NOT NULL,
  "operador_nome" VARCHAR(160),
  "qr_code_bipado" VARCHAR(160),
  "tamanho" INTEGER,
  "qtd_apontada" INTEGER NOT NULL,
  "lote_material" VARCHAR(80),
  "defeito" BOOLEAN NOT NULL DEFAULT false,
  "observacao" TEXT,
  "foto_defeito" TEXT,
  "detalhes_json" JSONB,
  "data_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shoe_stage_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "shoe_stage_logs_company_id_talao_id_etapa_idx" ON "shoe_stage_logs"("company_id", "talao_id", "etapa");
CREATE INDEX IF NOT EXISTS "shoe_stage_logs_company_id_data_hora_idx" ON "shoe_stage_logs"("company_id", "data_hora" DESC);
