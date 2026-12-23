# ValuGrid

**Every Unit Has a Value.**

ValuGrid is a real-estate pricing and sales platform built for the Namaskar AI
Price & Sell developer assessment. It models apartment inventory, pricing,
discount approvals, holds, bookings and realised-price reporting.

## Current implementation

- Unit Explorer with project, tower, phase and unit administration, filtering,
  role-aware visibility and expiring holds.
- Price Pulse with configurable tower pricing, price history and booking ladder.
- Deal Impact with discount policy, approvals and booking-time validation.
- Booking Studio with illustrative cost sheets, buyer details and immutable
  price snapshots. Booking is transaction protected.
- Phase Planner with manual and threshold based release.
- Revenue Lens based on booking snapshots in Asia/Kolkata reporting weeks.
- Admin user listing, role changes and deletion safeguards.
- Aurora Heights demo seed with 200 units.

External clients can read released inventory and pricing, hold and book units,
and create and track discount requests through the API-key interface. The
application also supports role-protected CSV exchange and queued webhook
delivery. See the [API reference](docs/api.md) and [local webhook demo](docs/webhook-demo.md).
The application API uses JWT login. See the [assessment checklist](docs/assessment-checklist.md)
for verification and submission status.

All currency, rates, charges and taxes in the demo are illustrative values, not
legal, tax, valuation or purchase advice.

## Architecture and stack

React, Vite, TypeScript, Tailwind CSS, Lucide, Axios; Node.js, Express,
TypeScript, Zod; PostgreSQL 16; Prisma 7 with the PostgreSQL driver adapter;
Docker Compose; Vitest and Supertest. The backend is a modular monolith.

```mermaid
flowchart LR
  Browser[React client] -->|/api| Express[Express API]
  Express --> Auth[JWT and role checks]
  Express --> Services[Inventory, pricing, discounts, bookings, reports]
  Services --> Prisma[Prisma Client and PostgreSQL adapter]
  Prisma --> PG[(PostgreSQL 16)]
  PG --> Triggers[Constraints and transaction triggers]
```

See [architecture](docs/architecture.md), [database design](docs/database-design.md),
[business rules](docs/business-rules.md), and [API reference](docs/api.md).

## Prerequisites

- Node.js 24 LTS and npm 11.
- Git.
- Docker Desktop with Compose and Linux containers.

On Windows, use `npm.cmd` in PowerShell. Keep the existing root `.env` and its
database credentials. On a new local checkout only, copy `.env.example` to
`.env` and fill in the database settings. Never put secrets in `VITE_` variables.

## Stable local demo (Windows)

After setup and migrations, run:

```powershell
.\Start-ValuGrid-Stable.ps1 -Build
```

Open **http://127.0.0.1:5517/**. The built site and API share one fixed
loopback address, with no development reloads or automatic expiry. Keep
Windows and Docker Desktop running. To reopen an already built demo, rerun the
launcher without **-Build**. This launcher disables external webhook delivery;
use the regular server and a trusted configured receiver to demonstrate webhooks.

## One-command local startup (Windows)

After the one-time install, migration and optional demo seed below, run:

```powershell
.\Start-ValuGrid.ps1
```

The launcher checks Docker and PostgreSQL, starts the API and frontend on
localhost, verifies readiness and opens the site. Use `-NoOpen` to skip opening
the browser. It never reseeds, resets, or migrates the database. Logs are in
`%TEMP%\ValuGrid`.

## Start PostgreSQL

```powershell
docker compose up -d postgres
docker compose ps
```

Wait for `valugrid-db` to report healthy. The container maps PostgreSQL to
`127.0.0.1:5432`; the named volume is retained when stopping the service.

## Install and migrate

```powershell
npm.cmd --prefix server ci
npm.cmd --prefix client ci
npm.cmd --prefix server run db:validate
npm.cmd --prefix server run db:generate
Push-Location server
npm.cmd exec -- prisma migrate deploy
Pop-Location
```

`migrate deploy` applies committed additive migrations. Do not use `migrate reset`
or `db push` for this project. Existing data is not reset by the documented setup.

## Seed the fictional demo

Set five separate private passwords of at least 12 characters in the ignored
root `.env`: `VG_SEED_ADMIN_PASSWORD`, `VG_SEED_MANAGER_PASSWORD`,
`VG_SEED_SALES1_PASSWORD`, `VG_SEED_SALES2_PASSWORD` and
`VG_SEED_SALES3_PASSWORD`. Do not pass them on the command line. The current
local demo credentials are kept only in `.env` and are not committed.

**Quick local demo passwords (fresh checkout only).** After copying
`.env.example` to your ignored local `.env` and configuring the database,
you can either choose five different memorable passphrases (12+ characters,
such as the pattern `role-private-word-digits`, not the literal pattern), or
run this command from the repo root to generate the five role-specific
passwords in one step. The command refuses to overwrite existing values.

```powershell
node -e "const fs=require('node:fs'), c=require('node:crypto'); const p='.env'; let s=fs.readFileSync(p,'utf8'); const roles=['ADMIN','MANAGER','SALES1','SALES2','SALES3']; for(const r of roles){const k='VG_SEED_'+r+'_PASSWORD'; const re=new RegExp('^'+k+'=[ \\t]*$','m'); if(!re.test(s))throw Error('Missing or already configured: '+k); s=s.replace(re,k+'=VG-'+r+'-'+c.randomBytes(6).toString('hex'));} fs.writeFileSync(p,s,'utf8');"
```

Find the generated passwords in the local `.env` file beside the account
variables listed below. Use them for your local demo, then run the seed.
Do not open the actual `.env` on a shared screen. No shared/default passwords
are published in the repository. This is a documentation-only clarification
after submission; the submitted application itself is unchanged.

```powershell
npm.cmd --prefix server run db:seed
```

On a fresh local database, this creates the fictional Aurora Heights project,
two towers, two pending phases, 200 units, illustrative charges and discount
rules, and the five demo accounts below. In Phase Planner, sign in as Admin and
release Phase 1 to give sales reps access. Phase 2 remains hidden until released.
Fresh towers are set to rise by INR 250/sq ft every two bookings so the price
ladder can be demonstrated live.

| Role | Email | Local password variable |
| --- | --- | --- |
| Admin | `admin@example.com` | `VG_SEED_ADMIN_PASSWORD` |
| Manager | `manager@example.com` | `VG_SEED_MANAGER_PASSWORD` |
| Sales rep 1 | `sales1@example.com` | `VG_SEED_SALES1_PASSWORD` |
| Sales rep 2 | `sales2@example.com` | `VG_SEED_SALES2_PASSWORD` |
| Sales rep 3 | `sales3@example.com` | `VG_SEED_SALES3_PASSWORD` |

Rerunning the seed fills in missing demo records; it does not reset existing
passwords, roles, phase state, bookings, prices, or other data. Change a seed
password variable before the account is first created; changing it later does
not rotate an existing password. The seed refuses production and non-loopback
database targets. Use a separate fresh database for a clean rehearsal; do not
reseed or reset an existing workspace as a way to rewind the demo.

Never paste password values into documentation, chat, Git, a recording, or a
public issue.

## Start the applications

In separate terminals:

```powershell
npm.cmd --prefix server run dev
npm.cmd --prefix client run dev
```

The API defaults to `http://127.0.0.1:5000`; Vite defaults to
`http://localhost:5173` and proxies `/api` to the API. The production Express
server serves `client/dist` when `NODE_ENV=production`.

## Health checks and verification

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health
Invoke-RestMethod http://127.0.0.1:5000/api/health/db
npm.cmd --prefix server run build
npm.cmd --prefix client run build
npm.cmd --prefix server test
```

The integration suite starts a disposable PostgreSQL 16 container named by
Docker and removes it afterwards. It uses the separate `vg_test` database and
does not touch `valugrid-db`.

## Documentation and demonstration

- [API routes and OpenAPI document](docs/api.md)
- [Permissions](docs/permissions.md)
- [Testing evidence and known warnings](docs/testing.md)
- [Competitor research](docs/competitor-research.md)
- [Demo script](docs/demo-script.md)
- [Assessment checklist](docs/assessment-checklist.md)
- [Development progress](DEVELOPMENT_PROGRESS.md)

Use the local server for the demo; no tunnel or hosted deployment is needed. External API and webhook settings are optional and documented in the API reference. Set any keys or webhook secrets privately in the ignored local .env.
