BEGIN;
-- AlterTable
ALTER TABLE "ReleasePhase" ADD COLUMN     "releaseMethod" TEXT,
ADD COLUMN     "releasedById" INTEGER;
UPDATE "ReleasePhase" SET "releaseMethod"='Historical' WHERE status='RELEASED';
CREATE FUNCTION vg_release_once() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='RELEASED' AND ROW(NEW.status,NEW."releasedAt",NEW."releaseMethod",NEW."releasedById") IS DISTINCT FROM ROW(OLD.status,OLD."releasedAt",OLD."releaseMethod",OLD."releasedById") THEN RAISE EXCEPTION 'Release already recorded'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER vg_release_once BEFORE UPDATE ON "ReleasePhase" FOR EACH ROW EXECUTE FUNCTION vg_release_once();
COMMIT;
