# Testing and verification

## Automated integration suite

Run from the repository root:

```powershell
npm.cmd --prefix server test
```

The runner creates a disposable PostgreSQL 16 container with a separate
`vg_test` database, deploys the six committed migrations there, runs Vitest and
removes the container in a `finally` block. It does not connect to or reset the
local `valugrid` database.

The suite covers inventory visibility and holds, pricing math and ladder
thresholds, discount approvals, cost sheet PDFs, atomic bookings and immutable
snapshots, phase release, reporting windows/cancellation treatment, and admin
permission plus logout revocation.

## Last recorded results

- Backend TypeScript build: passed.
- Frontend TypeScript check and production Vite build: passed.
- Integration suite: 7 test files, 21 tests passed.
- PostgreSQL readiness against local `valugrid`: `{"status":"ok","database":"connected"}`.
- Production app root: HTTP 200.
- Demo admin, manager and sales1 login checks: passed.
- Demo fixture count: 200 units.
- Six migrations applied to isolated test database; local schema reported up to date.

The pg driver emitted a deprecation warning about overlapping `client.query()`
calls in concurrent integration tests. It did not fail the suite. The local
PowerShell sandbox blocks Docker unless the command receives the required local
Docker access; the approved run completed successfully.

## Known verification gaps

- The public tunnel URL was issued and the tunnel registered, but DNS lookup of
  the random hostname from the local PowerShell environment failed during this
  session. Reachability from an independent network has not been confirmed.
- API keys, webhooks, CSV import/export and Swagger UI are not implemented or
  tested.
- No screen recording exists.
- No clean-machine install rehearsal was completed.
