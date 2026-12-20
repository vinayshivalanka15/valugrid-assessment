# Sell.Do public product research

Research checked 17 December 2026. These notes describe claims on Sell.Do's own
public pages; they are not independent verification of product behavior. No
competitor branding, copy or visual layout was copied into ValuGrid.

## Observations

- Sell.Do's inventory and negotiation page describes projects/towers/units,
  live availability, cost sheets and approval-driven offers as parts of its
  real-estate inventory workflow.
- Its public channel-partner page describes scoped inventory access, expiring
  holds, booking requests and controlled visibility of margins and other
  partners' pipelines.
- The developer page describes bearer-token API access and lists inventory,
  bookings, reports and webhook registration. It says full API documentation is
  shared with customers; the public page is not a complete API specification.
- Its pricing page says quotes depend on team size, modules, AI and communication
  usage, and directs users to request a quote rather than publishing a fixed rate.

## ValuGrid design decisions

ValuGrid models unit-level status, expiring holds, configurable illustrative
pricing, discount approvals and immutable booking snapshots. It uses PostgreSQL
transactions and server-side permission checks. It does not implement Sell.Do's
lead CRM, channel-partner portal, payment collection, AI features or customer
integrations. These are scope distinctions, not comparative superiority claims.

## Public sources

- [Inventory and Negotiations](https://www.sell.do/real-estate-crm/inventory-and-negotiations)
- [Channel Partner Inventory & Booking Access](https://www.sell.do/real-estate-crm/channel-partners/inventory-booking-access)
- [Developer Platform & API](https://www.sell.do/developers)
- [Sell.Do Pricing](https://www.sell.do/pricing)

Public marketing pages were accessible; no authenticated product demo or private
documentation was accessed. Do not infer unlisted features from these pages.
