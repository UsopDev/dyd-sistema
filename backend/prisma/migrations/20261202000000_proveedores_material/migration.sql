-- CreateTable
CREATE TABLE "proveedores" (
    "id_proveedor" UUID NOT NULL DEFAULT gen_random_uuid(),
    "razon_social" VARCHAR(150) NOT NULL,
    "ruc" VARCHAR(15),
    "contacto" VARCHAR(100),
    "telefono" VARCHAR(20),
    "email" VARCHAR(120),
    "direccion" VARCHAR(200),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id_proveedor")
);

-- CreateIndex
CREATE UNIQUE INDEX "proveedores_ruc_key" ON "proveedores"("ruc");

-- AlterTable
ALTER TABLE "materiales" ADD COLUMN "id_proveedor" UUID;

-- CreateIndex
CREATE INDEX "materiales_id_proveedor_idx" ON "materiales"("id_proveedor");

-- AddForeignKey
ALTER TABLE "materiales" ADD CONSTRAINT "materiales_id_proveedor_fkey" FOREIGN KEY ("id_proveedor") REFERENCES "proveedores"("id_proveedor") ON DELETE SET NULL ON UPDATE CASCADE;
