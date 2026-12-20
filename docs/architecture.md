# ValuGrid architecture

## Runtime layout

ValuGrid is a modular monolith. The React and Vite client presents the workflows;
Express owns validation, authentication, authorization and business operations.
Modules are organized by inventory, pricing, discounts, booking, reports and
identity. Prisma 7 uses `@prisma/adapter-pg` and `pg` to communicate with
PostgreSQL 16. SQL constraints, partial unique indexes and triggers enforce
invariants that must hold across concurrent API requests.

```mermaid
flowchart TB
  UI[React and TypeScript client] -->|Bearer JWT| API[Express application]
  API --> Middleware[Zod validation, error mapping, role guards]
  Middleware --> Modules[Inventory · Pricing · Discounts · Booking · Reports · Identity]
  Modules --> Prisma[Prisma Client]
  Prisma --> PG[(PostgreSQL 16)]
  Modules --> PDF[PDFKit cost sheets]
  Worker[In-process hold and phase scheduler] --> Modules
```

`server/src/app.ts` configures the Express app, while `server/src/server.ts`
owns the listener, scheduled checks and graceful shutdown. A single Prisma
client is reused per process. The database URL is constructed in memory from
root `.env` settings after encoding its components; it is never logged.

## Request and data flow

1. The client signs in with email and password; bcrypt verifies the stored hash.
2. The API returns a two-hour JWT. Protected requests resolve the active user
   from PostgreSQL and apply route-level role checks.
3. Zod rejects unexpected request properties and invalid values.
4. Domain routes perform reads or call transaction-bound operations.
5. PostgreSQL constraints and triggers protect data integrity and concurrency.
6. Decimal values remain exact strings/Prisma Decimal until formatted for display.

The JWT signing key and revocation map are process-local. Restarting the server
invalidates all sessions. There is no refresh token, cross-process session store
or production key rotation mechanism.

## Background work

The server checks pending phase release and expired holds every 15 seconds.
This is a single-process scheduler and has no distributed lease. Run one API
process per database until a distributed worker lock is implemented.

## Deployment topology

Local development runs Vite and Express separately. Production Express serves
the compiled client from `client/dist`. The current demo tunnel exposes the
single-origin app and API; protected routes still require login. It is a
temporary developer-hosted demo, not a durable production deployment.

## Security boundaries

- The root `.env` is ignored. The client never receives database credentials.
- Health responses contain no connection details.
- CORS is enabled for the configured client origin in development; production
  uses a same-origin client and API.
- Protected routes validate JWTs and re-read the user role from the database.
- Logs should not contain passwords, bearer tokens, buyer phone or connection
  strings.
- Webhook destinations, API keys and CSV integrations are not implemented.
