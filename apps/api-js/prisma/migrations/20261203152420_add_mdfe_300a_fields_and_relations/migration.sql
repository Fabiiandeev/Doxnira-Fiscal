-- AlterTable: MdfeDraft 3.00a+ fields
ALTER TABLE "mdfe_drafts"
  ADD COLUMN IF NOT EXISTS "access_key" VARCHAR(44),
  ADD COLUMN IF NOT EXISTS "protocol" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "authorized_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "modal" VARCHAR(2) DEFAULT '1',
  ADD COLUMN IF NOT EXISTS "tp_emis" VARCHAR(2) DEFAULT '1',
  ADD COLUMN IF NOT EXISTS "total_cargo_value" DECIMAL(15,2),
  ADD COLUMN IF NOT EXISTS "total_gross_weight" DECIMAL(15,4),
  ADD COLUMN IF NOT EXISTS "cargo_unit" VARCHAR(2) DEFAULT '01',
  ADD COLUMN IF NOT EXISTS "prod_pred_json" JSONB,
  ADD COLUMN IF NOT EXISTS "ciot_json" JSONB,
  ADD COLUMN IF NOT EXISTS "vale_ped_json" JSONB;

-- AlterTable: MdfeVehicle 1:N (tracao + ate 3 reboques)
DROP INDEX IF EXISTS "mdfe_vehicles_mdfe_draft_id_key";
ALTER TABLE "mdfe_vehicles"
  ADD COLUMN IF NOT EXISTS "vehicle_role" VARCHAR(20) NOT NULL DEFAULT 'TRACAO';
CREATE INDEX IF NOT EXISTS "mdfe_vehicles_mdfe_draft_id_idx" ON "mdfe_vehicles"("mdfe_draft_id");

-- AlterTable: MdfeInsurance 1:N
DROP INDEX IF EXISTS "mdfe_insurances_mdfe_draft_id_key";
CREATE INDEX IF NOT EXISTS "mdfe_insurances_mdfe_draft_id_idx" ON "mdfe_insurances"("mdfe_draft_id");
