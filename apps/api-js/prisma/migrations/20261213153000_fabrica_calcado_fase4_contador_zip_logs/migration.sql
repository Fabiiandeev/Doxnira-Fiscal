-- Migration #45 (expand-only): Fabrica de Calcado — FASE 4
-- Portal do Contador Fabrica — Logs de Download e Cache de ZIP por Mes

CREATE TABLE IF NOT EXISTS "shoe_accountant_zip_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "accountant_user_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "mes_ano" VARCHAR(7) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_path" TEXT NOT NULL,
    "download_token" VARCHAR(120) NOT NULL,
    "arquivos_qtd" INTEGER NOT NULL DEFAULT 0,
    "tamanho_bytes" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoe_accountant_zip_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shoe_accountant_zip_logs_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shoe_accountant_zip_logs_download_token_key"
  ON "shoe_accountant_zip_logs"("download_token");
CREATE INDEX IF NOT EXISTS "shoe_accountant_zip_logs_lookup_idx"
  ON "shoe_accountant_zip_logs"("accountant_user_id", "company_id", "mes_ano", "tipo", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "shoe_accountant_zip_logs_company_id_created_at_idx"
  ON "shoe_accountant_zip_logs"("company_id", "created_at" DESC);
