BEGIN;
-- CreateEnum
CREATE TYPE "DiscountStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'USED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DiscountReason" AS ENUM ('LOYALTY', 'REFERRAL', 'EARLY_PAYMENT', 'NEGOTIATION');

-- CreateTable
CREATE TABLE "DiscountPolicy" (
    "id" SERIAL NOT NULL,
    "sales" DECIMAL(5,2) NOT NULL,
    "manager" DECIMAL(5,2) NOT NULL,
    "administrator" DECIMAL(5,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscountPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscountRequest" (
    "id" SERIAL NOT NULL,
    "deal" TEXT NOT NULL,
    "unitId" INTEGER NOT NULL,
    "priceId" INTEGER NOT NULL,
    "policyId" INTEGER NOT NULL,
    "requesterId" INTEGER NOT NULL,
    "reviewerId" INTEGER,
    "reason" "DiscountReason" NOT NULL,
    "percent" DECIMAL(5,2) NOT NULL,
    "amount" DECIMAL(30,2) NOT NULL,
    "realised" DECIMAL(30,2) NOT NULL,
    "authority" "Role",
    "status" "DiscountStatus" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "DiscountRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiscountRequest_status_authority_idx" ON "DiscountRequest"("status", "authority");

-- CreateIndex
CREATE INDEX "DiscountRequest_requesterId_unitId_deal_idx" ON "DiscountRequest"("requesterId", "unitId", "deal");

-- AddForeignKey
ALTER TABLE "DiscountRequest" ADD CONSTRAINT "DiscountRequest_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DiscountRequest" ADD CONSTRAINT "DiscountRequest_priceId_fkey" FOREIGN KEY ("priceId") REFERENCES "PriceHistory"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DiscountRequest" ADD CONSTRAINT "DiscountRequest_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "DiscountPolicy"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DiscountRequest" ADD CONSTRAINT "DiscountRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DiscountRequest" ADD CONSTRAINT "DiscountRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DiscountPolicy" ADD CONSTRAINT valid_limits CHECK (sales>=0 AND sales<=manager AND manager<=administrator AND administrator>0 AND administrator<100);
ALTER TABLE "DiscountRequest" ADD CONSTRAINT valid_impact CHECK (percent>0 AND percent<100 AND amount>0 AND realised>0),
 ADD CONSTRAINT independent_review CHECK ("reviewerId" IS NULL OR ("reviewerId"<>"requesterId" AND "reviewedAt" IS NOT NULL AND comment IS NOT NULL AND length(trim(comment))>0)),
 ADD CONSTRAINT decision_required CHECK (authority IS NULL OR status NOT IN ('APPROVED','USED','REJECTED') OR "reviewerId" IS NOT NULL);
INSERT INTO "DiscountPolicy" (sales,manager,administrator) VALUES (1,3,10);
COMMIT;
