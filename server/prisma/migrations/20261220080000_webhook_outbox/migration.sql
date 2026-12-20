BEGIN;
CREATE TABLE "WebhookOutbox" (
  id bigserial PRIMARY KEY,
  event text NOT NULL,
  payload jsonb NOT NULL,
  "occurredAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "nextAttemptAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0,
  "deliveredAt" timestamptz(3)
);
CREATE INDEX "WebhookOutbox_deliveredAt_nextAttemptAt_id_idx"
  ON "WebhookOutbox" ("deliveredAt", "nextAttemptAt", id);

-- Triggered inside the same transaction as the change. Rollback removes the event.
CREATE FUNCTION vg_webhook_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  project_code text;
  unit_code text;
  event_type text;
  detail jsonb;
  unit_id integer;
BEGIN
  IF TG_TABLE_NAME = 'Unit' THEN
    unit_id := NEW.id;
    event_type := 'unit.status_changed';
    detail := jsonb_build_object('previousStatus', OLD.status, 'status', NEW.status);
  ELSIF TG_TABLE_NAME = 'Booking' THEN
    unit_id := NEW."unitId";
    event_type := 'booking.created';
    detail := jsonb_build_object('bookingReference', NEW.reference,
      'listPrice', NEW.snapshot ->> 'list', 'realisedPrice', NEW.snapshot ->> 'realised',
      'total', NEW.snapshot ->> 'total');
  ELSIF TG_TABLE_NAME = 'PriceHistory' THEN
    unit_id := NEW."unitId";
    event_type := 'price.changed';
    detail := jsonb_build_object('previousPrice', NEW."previousPrice"::text,
      'newPrice', NEW."newPrice"::text, 'baseRate', NEW."baseRate"::text,
      'reason', NEW.reason);
  ELSIF TG_TABLE_NAME = 'DiscountRequest' THEN
    unit_id := NEW."unitId";
    event_type := CASE NEW.status WHEN 'APPROVED' THEN 'discount.approved' ELSE 'discount.rejected' END;
    detail := jsonb_build_object('discountRequestId', NEW.id, 'status', NEW.status,
      'percent', NEW.percent::text, 'amount', NEW.amount::text, 'reason', NEW.reason);
  ELSE
    RAISE EXCEPTION 'Unexpected webhook source';
  END IF;

  SELECT p.code, u.code INTO STRICT project_code, unit_code
  FROM "Unit" u JOIN "Project" p ON p.id = u."projectId" WHERE u.id = unit_id;
  -- An event deliberately excludes buyer details, internal contact data and free-text comments.
  INSERT INTO "WebhookOutbox" (event, payload) VALUES
    (event_type, jsonb_build_object('projectCode', project_code, 'unitCode', unit_code) || detail);
  RETURN NEW;
END $$;

CREATE TRIGGER vg_webhook_unit_status AFTER UPDATE OF status ON "Unit"
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION vg_webhook_event();
CREATE TRIGGER vg_webhook_booking AFTER INSERT ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION vg_webhook_event();
CREATE TRIGGER vg_webhook_price AFTER INSERT ON "PriceHistory"
  FOR EACH ROW WHEN (NEW."previousPrice" IS NOT NULL AND NEW."previousPrice" IS DISTINCT FROM NEW."newPrice")
  EXECUTE FUNCTION vg_webhook_event();
CREATE TRIGGER vg_webhook_discount_insert AFTER INSERT ON "DiscountRequest"
  FOR EACH ROW WHEN (NEW.status IN ('APPROVED', 'REJECTED')) EXECUTE FUNCTION vg_webhook_event();
CREATE TRIGGER vg_webhook_discount_update AFTER UPDATE OF status ON "DiscountRequest"
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('APPROVED', 'REJECTED'))
  EXECUTE FUNCTION vg_webhook_event();
COMMIT;
