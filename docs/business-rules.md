# ValuGrid business rules

All money, fees and taxes below are illustrative assessment values. They are
not legal or tax advice and do not represent government quotations.

## Inventory visibility and lifecycle

Administrators can view all phases. Managers and sales representatives receive
only released phases from project, unit and detail queries. Release does not
automatically make blocked units available. An administrator explicitly opens
eligible inventory. Holds expire against database time; the API also runs a
15-second sweep. A sales representative can release their own hold; an admin
can release any hold.

The state lifecycle is guarded by routes and PostgreSQL checks/triggers:

```mermaid
stateDiagram-v2
  [*] --> BLOCKED
  BLOCKED --> AVAILABLE: admin opens after phase release
  AVAILABLE --> ON_HOLD: atomic hold
  ON_HOLD --> AVAILABLE: owner/admin release or expiry
  ON_HOLD --> BOOKED: valid held booking transaction
  AVAILABLE --> BOOKED: booking transaction
  BOOKED --> CANCELLED: administrator cancels
  CANCELLED --> AVAILABLE: admin reopens released unit
  CANCELLED --> BLOCKED: admin blocks
```

Cancelled inventory is not silently re-hidden when its phase is already
released. A cancelled booking is retained for reporting and audit; it does not
reserve the unit.

## Price Pulse formula

```text
adjusted rate = base rate + floor number × floor rise + tower premium
list price = round(carpet area × adjusted rate
                   + applicable view premium + applicable corner premium, 2)
```

Base, floor rise and tower premium are INR per square foot; view and corner
premiums are fixed INR amounts per apartment. A missing view match adds zero.
Only positive-area units and nonnegative pricing components are accepted. The
database stores exact `numeric` values. UI values are illustrative list prices
before charges and discounts.

The ladder counts completed bookings while enabled. On each configured
threshold, the tower row is serialized and the base rate advances atomically.
The triggering booking retains the quote used at booking. Cancellation does
not reverse an already applied ladder increase; a later rebooking can count as
a new booking.

## Discounts

Illustrative initial maximums are 1% for sales, 3% for managers and 10% for
administrators. These are configurable policy values, not universal company
rules. Sales above their limit require an independent manager or administrator;
managers above their limit require an administrator. Self-approval is rejected.
Only approved requests matching the booking unit, deal, current price and policy
can be consumed in a booking. A new quote invalidates an older approval.

The discount is list price × percentage ÷ 100, rounded half up to paise.
Realised property price is list price less that discount. Taxes and other
illustrative charges are excluded from realised property revenue.

## Booking and cost sheets

Cost sheet and booking use the same server-side calculation logic. The order is:

1. Calculate list price from the current quote.
2. Subtract the approved discount to get realised property price.
3. Add illustrative parking charge.
4. Apply illustrative GST and stamp duty to the configured taxable base.
5. Add fixed registration charge.
6. Round amounts to paise and save the complete snapshot.

The booking transaction locks the unit and tower in a consistent order, checks
hold ownership, current quote and discount approval, inserts the booking and
snapshot, changes inventory status, and runs ladder effects atomically. The
database prevents multiple active bookings for one unit. A competing request
gets a conflict instead of silently creating a second booking.

The snapshot stores values and rule context so later rate, discount or charge
changes do not rewrite prior bookings. Database guards reject snapshot edits.

## Revenue Lens

Reporting uses the booked snapshot and Asia/Kolkata calendar-week boundaries.
Cancelled bookings are excluded from realized revenue. The report separates
property value from taxes and charges, and groups results by representative,
tower and discount reason where available.

## Open business decisions

- Final discount authority bands and reasons.
- Official tax bases, GST applicability and stamp duty rules.
- Whether BHK may be fractional and carpet area source of truth.
- Ground-floor/basement numbering and naming vocabulary for facing/views.
- Whether booking cancellation needs approval and whether rebooking retains
  the original buyer or discount request.
- Multi-instance scheduler, token persistence and audit retention.
