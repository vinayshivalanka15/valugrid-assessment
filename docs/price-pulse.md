# Price Pulse

All amounts are illustrative INR. A tower has one current rule set. Admins edit
it with PUT /api/pricing/towers/:id using the revision from GET on the same route.
Stale edits return 409. Rates and premiums are decimal strings. The view
dictionary uses trimmed, lowercase names. Unmatched views add zero.

```text
rate = tower base + floor number × floor rise + tower premium
list = round(carpet area × rate + fixed view premium + fixed corner premium, 2)
```

The three rate terms are INR per square foot. Floor zero has no rise.
The view premium is charged once. Only corner homes pay the corner amount.
PostgreSQL numeric rounds half up for these positive values. Example with
1,000.55 sq ft on floor 5, ₹6,000 base, ₹10 rise, ₹50 tower premium,
₹500 view and ₹25.01 corner gives ₹6,103,880.01. No taxes or charges included.

The migration stores a TowerRate series and appends PriceHistory on creation,
pricing edits, pricing-related unit edits, booking and cancellation. Inputs
are stored on each quote. Pricing edits refresh all non-booked quotes in that
tower, even if the resulting amount is unchanged. The latest quote ID is the
pricing context. GET /api/pricing/units/:id returns newest first. Sales and
manager queries require a released phase. The inventory filters use list price.

## Ladder and booking integration

The step defaults to zero (off) and the threshold defaults to five. Changes to
the threshold or step reset progress. A transition into BOOKED counts once
while enabled. Rewriting BOOKED does not count. At the threshold the last
booking retains its original quote. Progress returns to zero and the base
increases for remaining inventory. Cancellation restores the current quote
without reducing the rate or counter. A later genuine rebooking counts again.

The PostgreSQL trigger serializes changes on the tower row and runs inside
the caller's transaction. The service must lock Unit first, then Tower, before
reading the final price or approving a discounted booking. Use READ COMMITTED,
validate holds and permissions, save the immutable booking snapshot and set
BOOKED in that transaction. Use a unique booking reference for retries. No public
booking action exists until Phase 7. A price history entry is not a buyer ledger.

Run npm.cmd --prefix server test with Docker to exercise the trigger directly
including simultaneous bookings and rollback. Apply migrations through Prisma
deploy on a fresh installation. Schema-only synchronization omits SQL triggers.
