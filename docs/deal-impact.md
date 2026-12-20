# Deal Impact

Choose a released, available apartment or one you hold. In Unit DNA, enter a
percentage, a non-sensitive deal reference (3–50 letters, digits, hyphens or
underscores) and a reason. Use a distinct reference per negotiation. References
are uppercased and scoped to the requester and unit. A replacement supersedes
the prior open request in that scope. Buyer identity is deferred to Phase 7.

The simulator uses the current list price. The API performs decimal calculations
with 40 significant digits. The discount is list price times percent divided by
100, rounded half up to paise. The realised amount is list price minus that
rounded discount, before illustrative charges. Percentages accept at most two
decimal places. Zero, negative, above-ceiling, sub-paise and full-price reductions
are rejected. Browser inputs cannot set the price, amount, actor or decision authority.

## Decision rules

| Request | Outcome under the initial illustrative policy |
| --- | --- |
| Sales through 1%, manager through 3%, administrator through 10% | Automatic policy approval |
| Sales over 1% through 3% | Independent manager or administrator |
| Sales or manager over 3% through 10% | Independent administrator |
| Anyone over 10% | Refused |

An administrator can change the global limits from the approval queue. Saving
creates a new immutable policy version. Existing approvals and pending requests
then require resubmission. The four fixed reasons are loyalty, referral, early
payment and negotiation. A manual decision requires a nonblank comment and a
different reviewer. Auto-approved requests have no reviewer. Requests retain
the requester, creation time, quote ID, policy, calculated amounts, decision and
any reviewer's ID, comment and time. Sales sees only its own released requests.
Managers have no booking right. An approval belongs to its requester and is
not transferable.

## API and future booking contract

All routes under /api/discounts require a bearer token.

- GET /policy returns current limits, ID and selectable reasons. PUT /policy
  requires the expected ID and sales, manager and administrator decimal strings.
- POST /preview takes unitId, priceId and a percent string. POST /requests
  also requires policyId, reason and deal.
- GET /requests returns the permitted history including stale and canReview.
  POST /requests/:id/review takes status APPROVED or REJECTED and comment.

Call consumeDiscount(tx, actor, { id, unitId, deal }) **inside** the booking
transaction. Supply the authenticated actor and the actual booking unit and deal.
The guard locks the unit and tower, checks hold ownership and matches the latest
price and policy IDs. A conditional update consumes a valid approval once.
Use the resulting stored amounts for the immutable snapshot. Roll back on any
later failure. No booking endpoint or public consumption route exists yet.

A new price history entry invalidates approval even if the amount later returns
to its prior value. A hold does not freeze pricing. A rate edit can require a
new approval even for a unit whose total stayed the same. The sales user should
refresh and resubmit. Booking and buyer-level enforcement remain Phase 7 work.
