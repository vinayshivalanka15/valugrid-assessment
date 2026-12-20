BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "InventoryStatus" AS ENUM ('BLOCKED', 'AVAILABLE', 'ON_HOLD', 'BOOKED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReleaseStatus" AS ENUM ('PENDING', 'RELEASED');

-- CreateEnum
CREATE TYPE "HoldStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'RELEASED', 'CONVERTED');

-- CreateTable
CREATE TABLE "Project" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tower" (
    "id" SERIAL NOT NULL,
    "projectId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "baseRate" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tower_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReleasePhase" (
    "id" SERIAL NOT NULL,
    "projectId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "ReleaseStatus" NOT NULL DEFAULT 'PENDING',
    "autoReleasePercent" DECIMAL(5,2),
    "releasedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReleasePhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" SERIAL NOT NULL,
    "projectId" INTEGER NOT NULL,
    "towerId" INTEGER NOT NULL,
    "releasePhaseId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "floorNumber" INTEGER NOT NULL,
    "unitNumber" INTEGER NOT NULL,
    "bhk" DECIMAL(4,1) NOT NULL,
    "carpetArea" DECIMAL(10,2) NOT NULL,
    "facing" TEXT NOT NULL,
    "view" TEXT NOT NULL,
    "isCorner" BOOLEAN NOT NULL,
    "status" "InventoryStatus" NOT NULL DEFAULT 'BLOCKED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitHold" (
    "id" SERIAL NOT NULL,
    "unitId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "HoldStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "UnitHold_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Project_code_key" ON "Project"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Tower_projectId_id_key" ON "Tower"("projectId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Tower_projectId_number_key" ON "Tower"("projectId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "ReleasePhase_projectId_id_key" ON "ReleasePhase"("projectId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReleasePhase_projectId_sequence_key" ON "ReleasePhase"("projectId", "sequence");

-- CreateIndex
CREATE INDEX "Unit_projectId_towerId_status_idx" ON "Unit"("projectId", "towerId", "status");

-- CreateIndex
CREATE INDEX "Unit_projectId_releasePhaseId_status_idx" ON "Unit"("projectId", "releasePhaseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_projectId_code_key" ON "Unit"("projectId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_towerId_floorNumber_unitNumber_key" ON "Unit"("towerId", "floorNumber", "unitNumber");

-- CreateIndex
CREATE INDEX "UnitHold_unitId_status_idx" ON "UnitHold"("unitId", "status");

-- CreateIndex
CREATE INDEX "UnitHold_status_expiresAt_idx" ON "UnitHold"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "Tower" ADD CONSTRAINT "Tower_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReleasePhase" ADD CONSTRAINT "ReleasePhase_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_projectId_towerId_fkey" FOREIGN KEY ("projectId", "towerId") REFERENCES "Tower"("projectId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_projectId_releasePhaseId_fkey" FOREIGN KEY ("projectId", "releasePhaseId") REFERENCES "ReleasePhase"("projectId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "UnitHold" ADD CONSTRAINT "UnitHold_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
COMMIT;
