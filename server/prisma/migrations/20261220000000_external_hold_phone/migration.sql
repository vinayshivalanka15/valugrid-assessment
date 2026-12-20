ALTER TABLE "UnitHold" ADD COLUMN "buyerPhone" TEXT;
ALTER TABLE "UnitHold" ADD CONSTRAINT "unit_hold_buyer_phone" CHECK ("buyerPhone" IS NULL OR "buyerPhone" ~ '^[+]91[0-9]{10}$');
