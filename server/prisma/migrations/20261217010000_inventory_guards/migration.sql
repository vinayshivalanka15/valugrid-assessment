BEGIN;
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGER', 'SALES_REP');
CREATE TABLE "User" (
    "id" SERIAL PRIMARY KEY,
    "email" TEXT NOT NULL UNIQUE,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL
);
ALTER TABLE "UnitHold"
    ADD COLUMN "heldByUserId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT valid_expiry CHECK ("expiresAt" > "createdAt");
CREATE UNIQUE INDEX "one_active_hold" ON "UnitHold"("unitId") WHERE "status" = 'ACTIVE';
ALTER TABLE "Tower" ADD CONSTRAINT valid_rate CHECK ("baseRate" > 0 AND "number" > 0);
ALTER TABLE "ReleasePhase" ADD CONSTRAINT valid_release CHECK (
    "sequence" > 0 AND ("autoReleasePercent" IS NULL OR "autoReleasePercent" BETWEEN 0 AND 100)
    AND (("status" = 'RELEASED') = ("releasedAt" IS NOT NULL))
);
ALTER TABLE "Unit" ADD CONSTRAINT valid_unit CHECK (
    "carpetArea" > 0 AND "bhk" > 0 AND "floorNumber" BETWEEN 0 AND 99 AND "unitNumber" BETWEEN 1 AND 99
    AND "code" ~ '^T[1-9][0-9]*-[0-9]{4}$'
    AND right("code",4) = lpad("floorNumber"::text,2,'0') || lpad("unitNumber"::text,2,'0')
);
COMMIT;
