# ValuGrid development progress

Updated: 17 December 2026.

## Completed phases

| Phase | Result | Commit |
| --- | --- | --- |
| 1 Infrastructure | Docker Compose, PostgreSQL and Git initialization | `7e0bbac` |
| 2 Application foundation | React/Vite/TypeScript and Express foundation | `a5bd6a7` |
| 3 Database foundation | Prisma schema, readiness query and database design | `354e8f3` |
| 4 Inventory and holds | Role-scoped explorer, holds and expiry | `87c8ada` |
| 5 Price Pulse | Decimal pricing, price history and booking ladder | `4ad616a` |
| 6 Deal Impact | Discount requests and approval policy | `0bd034e` |
| 7 Booking Studio / Shield | PDF cost sheets, snapshots and transactional booking | `94b200b` |
| 8 Phase Planner | Manual and threshold-based inventory release | `b4f41c2` |
| 9 Revenue Lens | IST weekly realized-price reporting | `840074f` |
| 10 Identity and permissions | Login, role enforcement, admin user management and logout revocation | Current commit |
| 12 Seed and test foundation | Idempotent 200-unit fixture and isolated PostgreSQL suite | Current commit |

Phase 11 integrations are not implemented. Phase 13 UI polish is partial. Phase
14 documentation is present for the implemented scope but screenshots and a
Swagger UI are absent. Phase 15 has a temporary demo tunnel; independent external
reachability, recording and submission are pending.

## Current demo fixture

The existing `valugrid` database schema was already up to date. Aurora Heights
was added with two towers, two release phases and 200 units. The seed does not
delete data; it skips duplicate project/tower/phase/unit keys. Five fictional
demo users are managed by the seed. Their separate passwords are stored only in
the ignored root `.env`. The currently selected demo administrator email is
`demo-admin@valugrid.example.com` because `admin@example.com` already existed.

## Verification

- `npm.cmd --prefix server run build`: passed.
- `npm.cmd --prefix client run build`: passed.
- `npm.cmd --prefix server test`: 7 files, 21 tests passed using isolated
  PostgreSQL 16 (`vg_test`); original `valugrid-db` was not reset.
- `GET /api/health`: 200.
- `GET /api/health/db`: 200, connected.
- Production client served by Express on local port 5001: HTTP 200.
- Admin, manager and sales1 login checks: passed.
- Seed reports 200 units.
- Local `prisma migrate status`: up to date. No migration was run against the
  existing database during this continuation.
- The quick tunnel container registered a URL; local PowerShell could not
  resolve the random hostname, so independent internet reachability is not
  confirmed.

The integration suite emits a pg deprecation warning in concurrent query tests.
No test failures occurred.

## Security and local service state

- Root `.env` contains original database settings plus private, randomly
  generated demo account passwords. It is ignored by Git.
- Source and recording remain local; no remote push, repository publication or
  email submission was performed.
- The temporary Cloudflare Quick Tunnel has no uptime guarantee. Stop the
  container `valugrid-demo-tunnel-20261217` and the demo server process when
  finished. The public URL is ephemeral.
- Demo login passwords are not recorded in this file or committed.

## Remaining work

1. Implement API keys and key-authenticated external routes.
2. Implement safe webhook endpoint registration, signed outbox delivery/retries.
3. Implement inventory CSV import and formula-safe booking export.
4. Complete role-aware navigation/UI polish and capture screenshots.
5. Add Swagger UI or serve the OpenAPI spec through the app.
6. Verify public tunnel from an independent network; choose durable hosting if
   required for the assessment.
7. Rehearse the complete demo and create the recording locally.
8. Review final assessment checklist and publish/share only after explicit
   approval.

## Current commit status

The current local commit contains logout revocation, booking detail access,
identity administration, production static-client hosting, seed script,
OpenAPI/API and assessment documentation. See `git log -1` for its hash. The
working tree is clean. No changes were pushed to a remote repository.
