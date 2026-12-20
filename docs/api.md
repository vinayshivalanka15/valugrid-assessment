# ValuGrid API reference

Base URL in local development: `http://127.0.0.1:5000`. All JSON requests use
`Content-Type: application/json`. Protected endpoints use
`Authorization: Bearer <JWT>`. Tokens expire after two hours. Logout revokes the
token for the lifetime of the current API process.

A machine-readable OpenAPI outline is in [openapi.yaml](openapi.yaml). This page contains examples for the complete API.

## External integrations

Set a private random key of at least 32 characters as **VG_EXTERNAL_API_KEY** in
the ignored root **.env**, then restart the API. The front end never needs this
key. All routes below require the **X-API-Key** header. Set
**VG_EXTERNAL_REP_EMAIL** to an existing sales rep, such as **sales1@example.com** in
the seeded demo, for hold, booking and discount operations. This rep owns the
activity in the app and reports. Use a dedicated sales rep for a real
integration. The key is trusted for the available projects; reads do not send
buyer contact details. Missing/invalid keys return 401; unset server configuration
returns 503. Use HTTPS outside loopback.

All paths in this table start with **/api/external/projects/PRJ-001**. **PRJ-001**
is the shared project code, **T1-0504** means tower 1, floor 05, unit 04, and the
buyer phone is **+91** followed by ten digits. Listed monetary values are decimal
strings in INR. The examples show excerpts of larger responses.

| Method and request | Example request body | Success example |
| --- | --- | --- |
| GET /units?limit=1&offset=0 | No body | 200 {"projectCode":"PRJ-001","nextOffset":1,"units":[{"unitCode":"T1-0504","status":"AVAILABLE","floorNumber":5,"bhk":"2","carpetArea":"1010","facing":"East","view":"River"}]} |
| GET /units/T1-0504 | No body | 200 {"projectCode":"PRJ-001","unitCode":"T1-0504","status":"AVAILABLE"} |
| GET /units/T1-0504/price | No body | 200 {"projectCode":"PRJ-001","unitCode":"T1-0504","currency":"INR","priceId":42,"chargeId":1,"policyId":1,"listPrice":"6500000.00","baseRate":"6000.00"} |
| POST /holds | {"unitCode":"T1-0504","buyerPhone":"+919000000001"} | 201 {"projectCode":"PRJ-001","unitCode":"T1-0504","status":"ON_HOLD","expiresAt":"2026-12-21T12:00:00.000Z"} |
| POST /bookings | {"unitCode":"T1-0504","buyerPhone":"+919000000001","buyerName":"Demo Buyer","plan":"Milestone","priceId":42,"chargeId":1} | 201 {"projectCode":"PRJ-001","unitCode":"T1-0504","reference":"VG-example","bookedAt":"2026-12-21T10:00:00.000Z","snapshot":{"list":"6500000.00","discount":"0.00","realised":"6500000.00","total":"7413000.00"}} |
| GET /bookings?limit=1 | No body | 200 {"projectCode":"PRJ-001","nextOffset":null,"bookings":[{"unitCode":"T1-0504","reference":"VG-example","bookedAt":"2026-12-21T10:00:00.000Z","cancelledAt":null,"plan":"Milestone","snapshot":{"list":"6500000.00"}}]} |
| POST /discount-requests | {"unitCode":"T1-0504","priceId":42,"policyId":1,"reason":"NEGOTIATION","percent":"2.00","deal":"LEAD-104"} | 201 {"projectCode":"PRJ-001","unitCode":"T1-0504","id":7,"status":"PENDING","percent":"2","amount":"130000","authority":"MANAGER"} |
| GET /discount-requests?limit=1 | No body | 200 {"projectCode":"PRJ-001","nextOffset":null,"requests":[{"unitCode":"T1-0504","id":7,"deal":"LEAD-104","status":"APPROVED","percent":"2","priceId":42,"policyId":1}]} |

Only released units can be looked up, priced, held, booked or discounted from
these routes. Unknown projects and hidden units return 404. Use IDs from the
current price response, not from the examples. A booking can omit both
**priceId** and **chargeId** to use the current quote, but should supply both if
the buyer already reviewed a price. At minimum send **unitCode** and
**buyerPhone**. Buyer name and email are optional; the default payment plan is
**Construction linked**. To use a discount, include its **discountId** and
matching **deal**. An above-limit request must still be approved by a manager
or admin in ValuGrid. The guarded transaction rechecks the price and discount,
locks the unit, and binds conversion to the same held phone. Two competing
bookings cannot both succeed, even across the browser and external API. A
conflict, stale quote or inactive approval returns 409.

## CSV exchange

Use a JWT (not an integration API key). All-or-nothing inventory import is for
administrators. It adds **BLOCKED** units to existing phases, projects and
towers. After reviewing a released phase's imported units, an admin can open
them in Unit Explorer. Duplicate positions are rejected with 409. The importer
accepts UTF-8 CSV of up to 1 MB and 2,000 rows; fields can be quoted.

```text
POST /api/exchange/inventory
Content-Type: text/csv
Authorization: Bearer <admin token>

projectCode,towerNumber,phaseSequence,floorNumber,unitNumber,bhk,carpetArea,facing,view,isCorner
PRJ-001,1,1,11,1,2,1010,East,River,false

201 Created
{"imported":1}
```

**GET /api/exchange/bookings?projectCode=PRJ-001** accepts a manager or admin JWT
and returns **200 text/csv** as a download. The project filter is optional.
Exported pricing comes from each immutable booking snapshot; cancelled rows
are marked and buyer/co-applicant contact details are omitted.

```csv
"reference","projectCode","tower","unitCode","bookedAt","cancelledAt","status","plan","listPrice","discount","realisedPrice","total","repEmail"
"VG-example","PRJ-001","Tower 1","T1-0504","2026-12-21T10:00:00.000Z","","BOOKED","Milestone","6500000.00","0.00","6500000.00","7413000.00","sales1@example.com"
```

## Webhooks

Set **VG_WEBHOOK_URL** in the local server environment. Use HTTPS for a trusted
receiver, or HTTP at **127.0.0.1** / **[::1]** for the local demo. The API sends a
JSON POST after a change commits. A 2xx acknowledgement marks it delivered;
errors retry asynchronously. Deduplicate on **id** because delivery is
at-least-once. Redirects are not followed. With no URL configured, no requests
are sent and events remain queued. Refrain from connecting a receiver to an
existing database unless you intend to process its queued events.

Supported events: **unit.status_changed**, **booking.created**, **price.changed**,
**discount.approved**, and **discount.rejected**. Headers include
**X-ValuGrid-Event** and **X-ValuGrid-Event-Id**. When the optional
**VG_WEBHOOK_SECRET** is configured (minimum 32 characters), verify the
**X-ValuGrid-Signature** using HMAC-SHA256 of the exact request bytes. The header
is **sha256=** followed by lowercase hex. Event payloads don't include buyer
contact details or private review comments.

```json
{
  "id": "vg-14",
  "event": "booking.created",
  "occurredAt": "2026-12-21T10:00:00.000Z",
  "data": {
    "projectCode": "PRJ-001",
    "unitCode": "T1-0504",
    "bookingReference": "VG-example",
    "listPrice": "6500000.00",
    "realisedPrice": "6370000.00",
    "total": "7263500.00"
  }
}
```

## Core application routes

## Health and identity

| Method and path | Authentication | Request | Success |
| --- | --- | --- | --- |
| `GET /api/health` | None | — | `200 {"status":"ok","service":"valugrid-api"}` |
| `GET /api/health/db` | None | — | `200 {"status":"ok","database":"connected"}`; generic `503` if query fails |
| `POST /api/auth/login` | None | `{ "email": "demo@example.com", "password": "<private>" }` | `200 { "token": "…", "user": {"id":1,"email":"…","role":"ADMIN"} }` |
| `POST /api/auth/logout` | Bearer JWT | `{}` | `204`; token is revoked in this process |
| `GET /api/auth/me` | Bearer JWT | — | Current `{id,email,role}` |
| `POST /api/auth/users` | Admin JWT | `{email,password,role}` | `201` with public user fields |

Passwords are 12 or more characters and at most 72 UTF-8 bytes. Roles are
`ADMIN`, `MANAGER`, and `SALES_REP`. Invalid login returns 401 without saying
whether the email exists.

## User management

All routes require an administrator JWT.

| Method and path | Request | Success |
| --- | --- | --- |
| `GET /api/admin/users` | — | User list without password hashes |
| `PATCH /api/admin/users/:id` | `{ "role": "MANAGER" }` | Updated public user |
| `DELETE /api/admin/users/:id` | — | `204`; current administrator cannot delete self |

## Inventory

All routes require JWT authentication. Non-admin users only receive released
inventory. The exact filters accepted by `GET /api/inventory/units` are
`projectId`, `towerId`, `page`, `floorNumber`, `bhk`, `status`, `facing`,
`view`, `q`, `min`, and `max`. Page size is 100. List-price values are decimal
strings. Responses contain unit rows, total and page.

| Method and path | Roles | Request / purpose |
| --- | --- | --- |
| `GET /api/inventory/projects` | All | Project/tower/phase view scoped to released stock for managers/sales |
| `POST /api/inventory/projects` | Admin | `{name,location,code}` |
| `PATCH /api/inventory/projects/:id` | Admin | `{name,location}` |
| `POST /api/inventory/towers` | Admin | `{projectId,name,number,baseRate}` |
| `PATCH /api/inventory/towers/:id` | Admin | `{name}` |
| `POST /api/inventory/phases` | Admin | `{projectId,name,sequence}` |
| `PATCH /api/inventory/phases/:id` | Admin | Phase fields accepted by the phase validator |
| `POST /api/inventory/phases/:id/release` | Admin | `{}`; records manual release |
| `POST /api/inventory/units` | Admin | `{projectId,towerId,releasePhaseId,floorNumber,unitNumber,carpetArea,bhk,facing,view,isCorner}` |
| `PATCH /api/inventory/units/:id` | Admin | Editable unit fields accepted by the unit validator |
| `GET /api/inventory/units` | All | Query filters listed above; unreleased rows are excluded for non-admin |
| `GET /api/inventory/units/:id` | All | Unit details if visible to caller |
| `POST /api/inventory/units/:id/hold` | Admin, sales | `{}`; creates an expiring hold |
| `POST /api/inventory/units/:id/release` | Admin, owning sales rep | `{}` |
| `POST /api/inventory/units/:id/open` | Admin | `{}`; opens eligible released inventory |
| `POST /api/inventory/units/:id/block` | Admin | `{}` |
| `POST /api/inventory/units/:id/cancel` | Admin | `{}`; cancels booked inventory |

Add **withCounts=1** to the authenticated unit-list request to include **counts** (total, available, onHold, booked) for the selected project/tower. These counts respect release visibility and are unaffected by the search or status filters. The normal paginated **total** still reflects the current filters.

## Pricing

All routes require JWT; edits require admin. Decimal inputs are strings.

| Method and path | Request / response |
| --- | --- |
| `GET /api/pricing/towers/:id` | Current base rate/rules, ladder progress and rate history |
| `GET /api/pricing/units/:id` | Unit price history newest first |
| `PUT /api/pricing/towers/:id` | `{baseRate,floorRise,towerPremium,cornerPremium,viewPremiums,threshold,stepRate,revision}`; stale revision returns 409 |

## Discounts

| Method and path | Roles | Request / response |
| --- | --- | --- |
| `GET /api/discounts/policy` | All | Current policy plus selectable reasons |
| `PUT /api/discounts/policy` | Admin | `{id,sales,manager,administrator}` decimal percentage strings |
| `POST /api/discounts/preview` | All | `{unitId,priceId,percent}`; returns list, discount, realised amount, authority and policy ID |
| `POST /api/discounts/requests` | All authenticated; manager booking restrictions still apply | `{unitId,priceId,percent,reason,deal,policyId}` |
| `GET /api/discounts/requests` | All | Sales sees own requests; others see permitted project requests |
| `POST /api/discounts/requests/:id/review` | Manager/admin | `{status:"APPROVED"|"REJECTED",comment}` |

## Booking Studio and reports

| Method and path | Roles | Request / response |
| --- | --- | --- |
| `GET /api/studio/charges` | All authenticated | Current charge rule |
| `POST /api/studio/charges` | Admin | `{parking,gst,stamp,registration}` |
| `POST /api/studio/sheet` | Admin/sales | `{unitId,priceId,chargeId,discountId?,deal?}`; downloadable PDF |
| `POST /api/studio/book` | Admin/sales | Cost-sheet selection plus `{buyer:{name,email,phone},coApplicant?,plan}`; returns booking reference, time and immutable snapshot |
| `GET /api/studio/bookings` | All authenticated | Sales sees own bookings; admin/manager see all |
| `GET /api/studio/bookings/:id` | All authenticated | One booking; sales is scoped to own bookings |
| `GET /api/reports/week?date=YYYY-MM-DD` | Admin/manager | Snapshot rows, totals, four-week trend, tower/rep/reason groups |

Phone format for a buyer is `+91` followed by ten digits. Payment plan is one
of `Construction linked`, `Down payment`, or `Milestone`.

## Error behavior

- `400`: request validation failure, with a generic field hint.
- `401`: missing, invalid, expired or revoked session.
- `403`: authenticated user lacks the required role.
- `404`: route or record not found.
- `409`: state, price, policy or uniqueness conflict; retry only after refreshing.
- `503`: database health check failure.
- `500`: generic internal error; stack trace and database connection details are
  not returned.

## Core application examples

Use the bearer token from login on all application requests except login and
health. IDs are example fixtures; select values returned by your local API.
Success responses below are abbreviated to the fields relevant to the action.

| Request | Example JSON body (dash means no body) | Example success response |
| --- | --- | --- |
| GET /api/health | - | 200 {"status":"ok","service":"valugrid-api"} |
| GET /api/health/db | - | 200 {"status":"ok","database":"connected"} |
| POST /api/auth/login | {"email":"vinay@example.com","password":"<local demo password>"} | 200 {"token":"<JWT>","user":{"id":1,"email":"vinay@example.com","role":"ADMIN"}} |
| POST /api/auth/logout | - | 204, empty |
| GET /api/auth/me | - | 200 {"id":1,"email":"vinay@example.com","role":"ADMIN"} |
| POST /api/auth/users | {"email":"rep4@example.com","password":"<private passphrase>","role":"SALES_REP"} | 201 {"id":6,"email":"rep4@example.com","role":"SALES_REP"} |
| GET /api/admin/users | - | 200 [{"id":6,"email":"rep4@example.com","role":"SALES_REP"}] |
| PATCH /api/admin/users/6 | {"role":"MANAGER"} | 200 {"id":6,"email":"rep4@example.com","role":"MANAGER"} |
| DELETE /api/admin/users/6 | - | 204, empty |
| GET /api/inventory/projects | - | 200 {"projects":[{"id":1,"code":"PRJ-001","phases":[],"towers":[]}],"holdHours":2} |
| POST /api/inventory/projects | {"code":"PRJ-002","name":"Demo Ridge","location":"Guwahati"} | 201 {"id":2,"code":"PRJ-002","name":"Demo Ridge","location":"Guwahati"} |
| PATCH /api/inventory/projects/2 | {"name":"Demo Ridge East","location":"Guwahati"} | 200 {"id":2,"code":"PRJ-002","name":"Demo Ridge East"} |
| POST /api/inventory/towers | {"projectId":1,"number":3,"name":"Tower 3","baseRate":"6000.00"} | 201 {"id":3,"projectId":1,"number":3,"name":"Tower 3","baseRate":"6000"} |
| PATCH /api/inventory/towers/3 | {"name":"Tower 3 East"} | 200 {"id":3,"name":"Tower 3 East"} |
| POST /api/inventory/phases | {"projectId":1,"sequence":3,"name":"Phase 3"} | 201 {"id":3,"sequence":3,"status":"PENDING"} |
| PATCH /api/inventory/phases/3 | {"autoReleasePercent":"65.00"} | 200 {"id":3,"autoReleasePercent":"65","status":"PENDING"} |
| POST /api/inventory/phases/1/release | - | 200 {"id":1,"status":"RELEASED","releaseMethod":"Manual"} |
| POST /api/inventory/units | {"projectId":1,"towerId":1,"releasePhaseId":1,"floorNumber":11,"unitNumber":1,"carpetArea":"1010.00","bhk":"2","facing":"East","view":"River","isCorner":false} | 201 {"id":201,"code":"T1-1101","status":"BLOCKED"} |
| PATCH /api/inventory/units/201 | {"releasePhaseId":1,"carpetArea":"1010.00","bhk":"2","facing":"East","view":"Garden","isCorner":false} | 200 {"id":201,"code":"T1-1101","view":"Garden"} |
| GET /api/inventory/units?projectId=1&q=T1-0504 | - | 200 {"total":1,"page":1,"size":100,"units":[{"id":44,"code":"T1-0504","status":"AVAILABLE","priceId":42,"listPrice":"6500000.00"}]} |
| GET /api/inventory/units/44 | - | 200 {"id":44,"code":"T1-0504","status":"AVAILABLE","mine":false} |
| POST /api/inventory/units/44/hold | - | 200 {"status":"ON_HOLD"} |
| POST /api/inventory/units/44/release | - | 200 {"status":"AVAILABLE"} |
| POST /api/inventory/units/44/block | - | 200 {"status":"BLOCKED"} |
| POST /api/inventory/units/44/open | - | 200 {"status":"AVAILABLE"} |
| POST /api/inventory/units/44/cancel | - | 200 {"status":"CANCELLED"} for an existing booking |
| GET /api/pricing/towers/1 | - | 200, tower rate, progress, revision and history |
| GET /api/pricing/units/44 | - | 200, unit price history with entries such as {"id":42,"newPrice":"6500000","baseRate":"6000"} |
| PUT /api/pricing/towers/1 | {"baseRate":"6000.00","floorRise":"25.00","towerPremium":"0.00","cornerPremium":"10000.00","viewPremiums":{"River":"20000.00"},"threshold":2,"stepRate":"250.00","revision":1} | 200, updated tower with revision 2 |
| GET /api/discounts/policy | - | 200 {"id":1,"sales":"1","manager":"3","administrator":"5","reasons":["LOYALTY","REFERRAL","EARLY_PAYMENT","NEGOTIATION"]} |
| PUT /api/discounts/policy | {"id":1,"sales":"1.00","manager":"3.00","administrator":"5.00"} | 200 {"id":2,"sales":"1","manager":"3","administrator":"5"} |
| POST /api/discounts/preview | {"unitId":44,"priceId":42,"percent":"2.00"} | 200 {"list":"6500000.00","percent":"2.00","policyId":1,"authority":"MANAGER","amount":"130000.00","realised":"6370000.00"} |
| POST /api/discounts/requests | {"unitId":44,"priceId":42,"policyId":1,"percent":"2.00","reason":"NEGOTIATION","deal":"LEAD-104"} | 201 {"id":7,"status":"PENDING","authority":"MANAGER","deal":"LEAD-104"} |
| GET /api/discounts/requests | - | 200 [{"id":7,"unitCode":"T1-0504","status":"PENDING","canReview":true}] for eligible manager |
| POST /api/discounts/requests/7/review | {"status":"APPROVED","comment":"Approved for demonstration"} | 200 {"id":7,"status":"APPROVED"} |
| GET /api/studio/charges | - | 200 {"id":1,"parking":"100000","gst":"5","stamp":"5","registration":"50000"} |
| POST /api/studio/charges | {"parking":"100000.00","gst":"5.00","stamp":"5.00","registration":"50000.00"} | 201 {"id":2,"parking":"100000","gst":"5","stamp":"5","registration":"50000"} |
| POST /api/studio/sheet | {"unitId":44,"priceId":42,"chargeId":1} | 200 application/pdf, attachment with filename CS-\<id\>.pdf |
| POST /api/studio/book | {"unitId":44,"priceId":42,"chargeId":1,"buyer":{"name":"Demo Buyer","email":"buyer1@example.com","phone":"+919000000001"},"plan":"Milestone"} | 201 {"reference":"VG-example","bookedAt":"2026-12-21T10:00:00.000Z","snapshot":{"unit":"T1-0504","list":"6500000.00"}} |
| GET /api/studio/bookings | - | 200 [{"reference":"VG-example","unitId":44,"cancelledAt":null,"plan":"Milestone","snapshot":{"unit":"T1-0504"}}] |
| GET /api/studio/bookings/1 | - | 200 {"reference":"VG-example","unitId":44,"cancelledAt":null,"plan":"Milestone","snapshot":{"unit":"T1-0504"}} |
| GET /api/reports/week?date=2026-12-21 | - | 200 {"start":"2026-12-21","end":"2026-12-27","rows":[],"total":{"count":0,"list":"0.00","realised":"0.00","discount":"0.00","average":"0.00"},"towers":[],"reps":[],"reasons":[],"trend":[]} |
