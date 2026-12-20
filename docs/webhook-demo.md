# Local webhook demo receiver

Run the normal ValuGrid database migrations before starting the API. For a local demonstration,
add the following to the ignored root .env and leave the target unset when not using webhooks:

    VG_WEBHOOK_URL=http://127.0.0.1:5055/webhook

From the project root, start the optional receiver in a separate terminal:

    node --env-file=.env server/scripts/webhook-receiver.mjs

Start or restart the ValuGrid API. Place a hold, book an available unit, change a price, or
review a discount. The receiver prints the event ID, type, project code and unit code and
returns HTTP 204. Allow a few seconds for the background delivery. If you set a private
VG_WEBHOOK_SECRET of at least 32 characters in .env, this receiver validates the signature.
Never commit your secret. To change the port, set VG_WEBHOOK_RECEIVER_PORT and update the
URL to match.

This is a loopback-only demo receiver, not a production service. It does not save the payload,
ships no data off the device, and only remembers recent IDs in memory. Restarting it clears
that memory. API changes are not blocked when the receiver is down: failed events remain in
the local database for retry. Unsetting VG_WEBHOOK_URL pauses delivery; those queued events
will be eligible again if a target is configured later.
