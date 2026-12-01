-- CreateEnum
CREATE TYPE "destinatario_alerta" AS ENUM ('INTERNO', 'CLIENTE');

-- CreateEnum
CREATE TYPE "nivel_alerta" AS ENUM ('PROXIMO', 'VENCIDO');

-- AlterTable
ALTER TABLE "alertas_preventivas"
  ADD COLUMN "destinatario" "destinatario_alerta" NOT NULL DEFAULT 'INTERNO',
  ADD COLUMN "nivel" "nivel_alerta" NOT NULL DEFAULT 'PROXIMO';

-- DropIndex
DROP INDEX "alertas_preventivas_id_programacion_proximo_mant_key";

-- CreateIndex
CREATE UNIQUE INDEX "alertas_preventivas_ciclo_destinatario_nivel_key"
  ON "alertas_preventivas"("id_programacion", "proximo_mant", "destinatario", "nivel");
