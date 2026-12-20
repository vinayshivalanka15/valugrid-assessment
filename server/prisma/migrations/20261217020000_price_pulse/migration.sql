BEGIN;
ALTER TABLE "Tower"
 ADD COLUMN "floorRise" decimal(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN "towerPremium" decimal(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN "cornerPremium" decimal(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN "viewPremiums" jsonb NOT NULL DEFAULT '{}',
 ADD COLUMN "threshold" integer NOT NULL DEFAULT 5,
 ADD COLUMN "stepRate" decimal(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN "progress" integer NOT NULL DEFAULT 0,
 ADD COLUMN "revision" integer NOT NULL DEFAULT 1,
 ADD CONSTRAINT positive_rules CHECK ("floorRise">=0 AND "towerPremium">=0 AND "cornerPremium">=0
   AND "threshold">0 AND "stepRate">=0 AND "progress" BETWEEN 0 AND "threshold"-1);

CREATE TABLE "PriceHistory" (
 id serial PRIMARY KEY,
 "unitId" integer NOT NULL REFERENCES "Unit"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "previousPrice" decimal(30,2),
 "newPrice" decimal(30,2) NOT NULL CHECK ("newPrice">0),
 "baseRate" decimal(14,2) NOT NULL,
 "context" jsonb NOT NULL,
 reason text NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX "PriceHistory_unitId_id_idx" ON "PriceHistory"("unitId",id);

-- Each row carries the inputs for recalculating that quote without today's rules.
CREATE FUNCTION vg_quote(t "Tower", u "Unit", why text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  rise numeric := t."floorRise" * u."floorNumber";
  premium numeric := coalesce((t."viewPremiums" ->> lower(trim(u.view)))::numeric, 0);
  corner numeric := CASE WHEN u."isCorner" THEN t."cornerPremium" ELSE 0 END;
  amount numeric := round(u."carpetArea" * (t."baseRate"+rise+t."towerPremium") + premium + corner, 2);
  previous numeric;
BEGIN
 SELECT "newPrice" INTO previous FROM "PriceHistory" WHERE "unitId"=u.id ORDER BY id DESC LIMIT 1;
 INSERT INTO "PriceHistory" ("unitId","previousPrice","newPrice","baseRate",context,reason)
 VALUES (u.id,previous,amount,t."baseRate",jsonb_build_object(
  'revision',t.revision,'area',u."carpetArea"::text,'floorRate',rise::text,
  'towerRate',t."towerPremium"::text,'view',u.view,'viewAmount',premium::text,
  'cornerAmount',corner::text,'floor',u."floorNumber",'corner',u."isCorner"),why);
END $$;

SELECT vg_quote(t,u,'Opening price') FROM "Unit" u JOIN "Tower" t ON t.id=u."towerId";

CREATE FUNCTION vg_tower_prices() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE u "Unit"; why text;
BEGIN
 IF ROW(NEW."baseRate",NEW."floorRise",NEW."towerPremium",NEW."cornerPremium",NEW."viewPremiums")
 IS DISTINCT FROM ROW(OLD."baseRate",OLD."floorRise",OLD."towerPremium",OLD."cornerPremium",OLD."viewPremiums") THEN
   why := CASE WHEN pg_trigger_depth()>1 THEN 'Booking milestone' ELSE 'Tower rates updated' END;
   FOR u IN SELECT * FROM "Unit" WHERE "towerId"=NEW.id AND status<>'BOOKED' ORDER BY id LOOP
     PERFORM vg_quote(NEW,u,why);
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vg_reprice AFTER UPDATE ON "Tower" FOR EACH ROW EXECUTE FUNCTION vg_tower_prices();

-- A booking transaction must lock the unit and then its tower before reading the quote.
-- The tower lock serializes both price changes and milestone counting.
CREATE FUNCTION vg_unit_prices() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t "Tower";
BEGIN
 IF TG_OP='UPDATE' AND NEW.status=OLD.status AND
   ROW(NEW."carpetArea",NEW."floorNumber",NEW.view,NEW."isCorner",NEW."releasePhaseId")
   IS NOT DISTINCT FROM ROW(OLD."carpetArea",OLD."floorNumber",OLD.view,OLD."isCorner",OLD."releasePhaseId")
 THEN RETURN NEW; END IF;
 SELECT * INTO STRICT t FROM "Tower" WHERE id=NEW."towerId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
   PERFORM vg_quote(t,NEW,'Opening price');
 ELSIF NEW.status='BOOKED' AND OLD.status<>'BOOKED' THEN
   PERFORM vg_quote(t,NEW,'Booking price locked');
   IF t."stepRate">0 THEN
     UPDATE "Tower" SET
      "baseRate"="baseRate"+CASE WHEN progress+1=threshold THEN "stepRate" ELSE 0 END,
      progress=(progress+1)%threshold, revision=revision+1, "updatedAt"=clock_timestamp()
     WHERE id=t.id;
   END IF;
 ELSIF OLD.status='BOOKED' AND NEW.status<>'BOOKED' THEN
   PERFORM vg_quote(t,NEW,'Booking cancelled');
 ELSIF NEW.status<>'BOOKED' AND ROW(NEW."carpetArea",NEW."floorNumber",NEW.view,NEW."isCorner",NEW."releasePhaseId")
    IS DISTINCT FROM ROW(OLD."carpetArea",OLD."floorNumber",OLD.view,OLD."isCorner",OLD."releasePhaseId") THEN
   PERFORM vg_quote(t,NEW,'Unit details updated');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vg_unit_price AFTER INSERT OR UPDATE ON "Unit" FOR EACH ROW EXECUTE FUNCTION vg_unit_prices();
CREATE TABLE "TowerRate" (
 id serial PRIMARY KEY,
 "towerId" integer NOT NULL REFERENCES "Tower"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "baseRate" numeric(14,2) NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX "TowerRate_towerId_id_idx" ON "TowerRate"("towerId",id);
INSERT INTO "TowerRate" ("towerId","baseRate") SELECT id,"baseRate" FROM "Tower";
CREATE FUNCTION vg_rate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR OLD."baseRate"<>NEW."baseRate" THEN
   INSERT INTO "TowerRate" ("towerId","baseRate") VALUES (NEW.id,NEW."baseRate");
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vg_track AFTER INSERT OR UPDATE ON "Tower" FOR EACH ROW EXECUTE FUNCTION vg_rate();
COMMIT;
