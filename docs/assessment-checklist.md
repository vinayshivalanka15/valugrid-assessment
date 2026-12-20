# ValuGrid assessment readiness

| Area | Evidence |
| --- | --- |
| Inventory and expiring holds | Role-filtered release visibility, matching status text and icons, and shared row locks. |
| Pricing | Floor, view, corner and tower adjustments; ladder updates and immutable prior booking amounts. |
| Discounts | Role limits and approval decision workflow, checked again at booking. |
| Booking | PDF cost sheet, buyer and optional co-applicant, payment plan, one active booking per unit. |
| Phase planner | Manual release and automatic threshold release. Pending phases are hidden from sales. |
| Revenue Lens | Weekly figures and discounts by rep, reason and tower, from booking snapshots. |
| Login | Role-specific navigation and five fictional example.com seed accounts. |
| Integrations | Key-protected inventory/prices/booking/discount routes, buyer-bound external holds, cross-channel booking concurrency, CSV exchange and queued webhook POST delivery. |
| Setup and docs | README, route examples, webhook payload and receiver instructions. Fresh demo applies eight migrations and seeds 200 units in two towers. |
| Automated verification | 28 integration tests across 10 files passed against a separate PostgreSQL database. Client and server builds passed. |

## Before submitting

- Rehearse the five live scenes from [demo-script.md](demo-script.md). Keep the
  assessment recording between three and five minutes and do not show credentials.
- Confirm that the reviewer can open the Git repository and video link. Check
  that local credentials, API keys and real buyer data are not in the files or
  history being shared.
- The brief says to email both links by 21 December 2026 at 11:59 pm IST.
  Local feature verification is not submission. No publication or email was
  performed by the local review.
- Production hosting and payments are outside the scope. The external API,
  webhook and CSV requirements are not optional.
