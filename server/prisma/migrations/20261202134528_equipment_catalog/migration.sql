-- AlterTable
ALTER TABLE "ProductionEquipment" ADD COLUMN     "catalogId" TEXT;

-- CreateTable
CREATE TABLE "EquipmentCatalogItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Other',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "source" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentCatalogItem_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ProductionEquipment" ADD CONSTRAINT "ProductionEquipment_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "EquipmentCatalogItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
