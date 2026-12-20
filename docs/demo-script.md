# ValuGrid assessment demo (3–5 minutes)

Record these five scenes on a fresh local copy of the fictional Aurora Heights
demo, not on the working database. Follow the README to install, migrate and
seed. A fresh seed has two pending phases, two towers, 200 units, a two-booking
ladder of INR 250/sq ft, and sample discount limits of 1% (rep) and 3% (manager).

Sign in before recording: Admin, Manager, and two separate browser profiles or
different browsers for Rep 1 and Rep 2. Keep only the app windows visible.
Never show a password, API key, .env, browser autofill, or real buyer data.
Use unique fictional records, such as Demo Buyer One, buyer1@example.com,
and +919000000001; change the suffix for each booking. Use the optional
co-applicant field only with fictional data. Rehearse on a different
disposable database so the recording starts with fresh phases and bookings.

| Time | Live scene | Show the evidence |
| --- | --- | --- |
| 0:00–0:40 | Admin opens **Phase 1** in Phase Planner. Refresh Rep 1’s Unit Explorer. | T1-0101 is now visible. T1-0106 is in Phase 2 on the Admin screen, but a sales rep cannot find it. Leave Phase 2 pending. |
| 0:40–1:40 | Rep 1 books **T1-0101**, then **T1-0102** on Tower 1 with no discounts. | Capture the first booking’s list price, then show the base rate rise from INR 6,000 to INR 6,250/sq ft in Price Pulse. Open Revenue Lens for the first booking and show its original list price remains locked; compare with a still-available Tower 1 unit’s current price/history. |
| 1:40–2:35 | Rep 1 requests **2%** on **T1-0103** with a listed reason. Manager approves with a comment. | While pending, the requested price cannot be used: only approved discounts appear in Booking Studio. After approval, reopen Booking Studio as the requesting rep, select the approved offer and book at that price. |
| 2:35–3:25 | Both reps open **T1-0104** in their own browser sessions before either confirms. Prepare the two booking forms with different fictional buyers and no hold. | Confirm in both windows as close together as possible without refreshing between actions. Show one success and the other conflict; after refresh the unit is booked once. Automated concurrency tests independently verify the simultaneous case. |
| 3:25–4:00 | Manager opens **Revenue Lens** for the week containing those live bookings. | Show list versus realised per unit and the discount total grouped by rep. Briefly show reason and tower breakdowns if time permits. |

After recording, watch the exported 3–5 minute video, verify all five outcomes
are visible and no credentials are shown, then verify the reviewer can access
both the repository and video links. This is a run sheet, not a recording.
