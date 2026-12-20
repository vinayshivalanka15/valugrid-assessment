BEGIN;
-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "developer" TEXT NOT NULL DEFAULT 'Independent developer';

-- CreateTable
CREATE TABLE "ChargeRule" (
    "id" SERIAL NOT NULL,
    "parking" DECIMAL(14,2) NOT NULL,
    "gst" DECIMAL(5,2) NOT NULL,
    "stamp" DECIMAL(5,2) NOT NULL,
    "registration" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "ChargeRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" SERIAL NOT NULL,
    "reference" TEXT NOT NULL,
    "unitId" INTEGER NOT NULL,
    "repId" INTEGER NOT NULL,
    "discountId" INTEGER,
    "buyer" JSONB NOT NULL,
    "coApplicant" JSONB,
    "plan" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "bookedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMPTZ(3),

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Booking_reference_key" ON "Booking"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_discountId_key" ON "Booking"("discountId");

-- CreateIndex
CREATE INDEX "Booking_bookedAt_idx" ON "Booking"("bookedAt");

-- CreateIndex
CREATE UNIQUE INDEX "one_active_booking" ON "Booking"("unitId") WHERE ("cancelledAt" IS NULL);

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_repId_fkey" FOREIGN KEY ("repId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "DiscountRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
INSERT INTO "ChargeRule"(parking,gst,stamp,registration) VALUES(100000,5,6,25000);
CREATE FUNCTION vg_protect_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD."cancelledAt" IS NOT NULL OR NEW."cancelledAt" IS NULL
 OR (to_jsonb(OLD)-'cancelledAt') IS DISTINCT FROM (to_jsonb(NEW)-'cancelledAt')
 THEN RAISE EXCEPTION 'Immutable booking'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vg_protect BEFORE UPDATE OR DELETE ON "Booking" FOR EACH ROW EXECUTE FUNCTION vg_protect_booking();
COMMIT;
