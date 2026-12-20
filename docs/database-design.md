# ValuGrid database design

The six committed migrations implement inventory, identity, pricing, discounts,
booking and release planning. The initial migration creates the inventory
foundation without fixture data. `npm.cmd --prefix server run db:seed` adds the
fictional Aurora Heights fixture idempotently; it does not delete rows.

## Architecture

Express uses one Prisma Client per process. Prisma 7 uses the pg driver through
@prisma/adapter-pg for pooling and SQL execution. The CLI and runtime share root
.env loading and validation. The URL is built in memory with encoded user,
password and database name. Do not log it. PostgreSQL 16 runs in Docker.

GET /api/health checks the API alone. GET /api/health/db runs SELECT 1 without
depending on any inventory table. Failure returns a generic 503. This does not
prove migration state or write access. On SIGINT or SIGTERM the HTTP listener
stops accepting requests and drains pending requests before Prisma disconnects.

## Entity relationships

```mermaid
erDiagram
    Project ||--o{ Tower : contains
    Project ||--o{ ReleasePhase : schedules
    Tower ||--o{ Unit : houses
    ReleasePhase ||--o{ Unit : groups
    Unit ||--o{ UnitHold : records
    User ||--o{ UnitHold : owns
    Project {
        int id PK
        string code UK
    }
    Tower {
        int id PK
        int projectId FK
        int number
        decimal baseRate
    }
    ReleasePhase {
        int id PK
        int projectId FK
        int sequence
        decimal autoReleasePercent
    }
    Unit {
        int id PK
        int projectId FK
        int towerId FK
        int releasePhaseId FK
        string code
        InventoryStatus status
    }
    UnitHold {
        int heldByUserId FK
        int id PK
        int unitId FK
        datetime expiresAt
        HoldStatus status
    }
```

Each child has exactly one parent on each incoming line. A parent may have zero
or more children. All foreign keys restrict parent deletion and key changes.

## Keys, indexes and responsibilities

- Project owns a globally unique, shared code, a display name and location.
  Names need not be unique. Normalize codes to uppercase before storage.
- Tower owns one base rate. The project and tower number pair is unique.
- ReleasePhase groups units across towers of one project. Sequence is unique
  within a project. A pending phase has no release time. Record actual release
  time when released. A null automatic threshold means manual release.
- Tower and ReleasePhase each expose a unique (projectId, id) pair so PostgreSQL
  can reference both columns. Unit uses the same projectId in both composite
  foreign keys. A phase in another project cannot match that pair.
  A third direct Project foreign key would duplicate this guarantee.
- Unit represents one physical home. Unique (projectId, code) allows code reuse
  across projects. Unique (towerId, floorNumber, unitNumber) prevents a second
  code for the same position. T1-0504 means tower 1, floor 05, position 04.
  The service derives the prefix from the immutable tower number. PostgreSQL
  checks the pattern and suffix. Floors span 00–99 and positions 01–99.
- Unit indexes start with project and tower or project and phase, then status.
  They support scoped availability lists and foreign key lookups. Unique
  constraints already create indexes for the corresponding keys.
- UnitHold preserves history. (unitId, status) supports active lookup and
  (status, expiresAt) supports the expiry worker. Neither ensures exclusivity.
  A partial unique index on unitId permits only one ACTIVE row. The required
  heldByUserId references User with restricted deletion. Users have a unique
  normalized email, a bcrypt password hash and a role. Customer links are deferred.

## Types and future checks

Integer identity keys stay internal. All instants use timestamptz with millisecond
precision. Exchange UTC timestamps. Prisma maintains updatedAt on Prisma writes.
Use exact decimals throughout and serialize decimal values as strings.

| Field | Precision | Proposed interpretation |
| --- | --- | --- |
| baseRate | 14,2 | 12 whole digits, two fractional, INR per square foot |
| carpetArea | 10,2 | Eight whole digits, two fractional, square feet |
| bhk | 4,1 | Allows fractional layouts such as 2.5 |
| autoReleasePercent | 5,2 | Supports 100.00 and hundredths of a percent |

Inventory checks require positive rates, area, BHK, phase sequence
and tower numbers, enforce 0 through 100 for thresholds, require expiry after
creation, and enforce release timestamp consistency. Facing and view remain
text until a vocabulary is approved. Corner classification is explicit.

## Proposed transitions

- BLOCKED to AVAILABLE after phase release and eligibility checks.
- AVAILABLE to BLOCKED on authorized withdrawal, or ON_HOLD on acquisition.
- ON_HOLD to AVAILABLE on expiry or release if still eligible, otherwise BLOCKED.
- ON_HOLD to BOOKED when the authorized holder converts a valid hold.
- BOOKED to CANCELLED retains booking history. Reopening requires explicit
  review before moving to AVAILABLE or BLOCKED.

Administrators manually open eligible units after releasing a phase. They may
cancel booked inventory and explicitly reopen it. Booking snapshots are
immutable; no payment ledger or payment reversal is implemented. Hold conversion
and booking are handled in one transaction.

## Expiry and concurrency enforcement

Hold acquisition locks the unit before checking database time and updating both
records. The scheduled sweep handles up to 100 overdue holds per pass and locks
one unit per transaction. An expired hold can be replaced in the same transaction.
Partial unique indexes enforce at most one ACTIVE hold and at most one booking
whose `cancelledAt` is null per unit. These indexes do not alone prevent a hold
and a booking from coexisting across tables.

Hold and booking writers lock the Unit row with `SELECT FOR UPDATE` inside a
transaction. They recheck release eligibility, booking state, hold owner and
expiry using database time. On conversion, the same transaction marks the hold
CONVERTED, inserts the booking and snapshot, and updates Unit.status. A unique
index conflict maps to an HTTP 409. The transaction lock coordinates a hold and
booking; the indexes are a final guard against duplicate same-table claims.

The process-local worker scans overdue holds in batches, locks units and applies
the same transition as lazy expiry. It runs every 15 seconds. It is not a
multi-instance scheduler; run one API instance until a distributed lease exists.
Racing holds/bookings and cancellation are covered by the integration suite.

## Immutable booking price

The booking transaction captures the current quote, adjustments, discount,
charges, taxes, total, calculation context, buyer and time as a JSON snapshot.
The database trigger rejects update/delete of booking rows, preserving the
snapshot. A separate correction ledger is not implemented. Historical prices
are never recomputed from a current tower rate.

## Proposed model roadmap

Several roadmap areas are implemented in later migrations. Integrations,
audit logging, separate Buyer/CoApplicant/PaymentPlan models and durable webhook
delivery remain future work.

| Area | Models and ownership |
| --- | --- |
| Identity and accountability | User owns holds and acts on approvals. AuditLog records actor, operation, entity and time. Add these before protected writes. |
| Pricing | PricingRule and PriceLadderRule define scoped adjustments and thresholds. PriceHistory records effective prices and their causes. ChargeRule supplies itemized illustrative charges. |
| Discounts | DiscountPolicy sets authorization limits. DiscountRequest links the unit, requester, DiscountReason, decision and approver. Only approved terms can enter a booking. |
| Booking | Booking binds Unit to Buyer and stores locked price terms. CoApplicant belongs to a booking. PaymentPlan defines the agreed schedule. Keep historical amounts independent of mutable rules. |
| Integrations | ApiKey stores a verifier and scopes. WebhookEndpoint describes a destination and subscriptions. WebhookEvent records a durable event for retryable delivery after a transaction commits. |

Resolve status semantics, authorization, retention and unique constraints during
the owning phase. Keep inventory writes behind the same service for UI and API callers.

## Fictional fixture and open questions

Aurora Developers, Aurora Heights (PRJ-001), Guwahati, Assam. Tower 1 is The
Horizon and tower 2 is The Summit. Ten floors per tower and ten homes per
floor give 200 homes. The local fixture includes one administrator, one manager
and three sales representatives. Login passwords are stored in the ignored
root `.env`; they are not documented here.

Confirm currency and area basis, basement and ground-floor numbering, fractional
BHK, hold duration and renewals, the threshold denominator and treatment of
cancellations, who can reopen units, and whether all units must have a phase
at creation. User roles exist; user provisioning policy and long-lived session
management remain operational decisions.
