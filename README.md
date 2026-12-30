# Rihal · Hotel Booking System

[Live demo](https://booking.vprox.tech/) · [Race lab](https://booking.vprox.tech/#lab) · [Run locally](#quick-start) · [Architecture](#architecture) · [Concurrency](#concurrency-and-retries) · [HTTP API](#http-api) · [Verification](#verification)

Two guests want the last room. One checks in on January 6 and leaves on January 9. The other checks in on January 8 and leaves on January 11. **Only the night of January 8 overlaps.** Rihal lets you send both requests, watch one guest hold the room for 30 seconds and see what happens when that hold expires.

The application also supports regular bookings at six fictional hotels. Guests can compare rates, book a stay and manage their trips. Staff can adjust prices, availability and departure restrictions. No payments are collected and no real rooms are reserved.

**[Measured locally](#reproduce-the-race)** · 100 simultaneous requests for the last room produced one hold and 99 sold-out responses in each of two scenarios.

![Rihal Race lab showing two three-night stays that share January 8](docs/screens/lab.png)

## Try it

1. Open [Race lab](https://booking.vprox.tech/#lab), sign in with Google and choose **Race for the last room**. One guest gets the hold. The other sees **Sold out**.
2. Let the countdown finish. Check the attempt history, then race again and confirm the winning hold. The lab has its own inventory and cannot consume rooms in the public catalog.
3. Open **Explore**, search for **Dubai** and choose a **Flexible** rate. Hold and confirm the room, then open **My trips** to review a date change and the new total. Cancel the demo stay when you finish.

The [hosted demo](https://booking.vprox.tech/) adds Google sign-in and account history. A local clone uses signed browser sessions and runs without Google credentials. The screenshots show the local application.

<details>
<summary>Explore the desktop and mobile layouts</summary>

![Hotel search and featured stays on desktop](docs/screens/explore.png)

<img src="docs/screens/mobile.png" width="320" alt="Rihal hotel search on a narrow mobile screen">

</details>

## Quick start

Install Git and either Docker Desktop with Linux containers or Docker Engine with the Compose plugin. Start Docker and allow network access for the first build. Compose includes Node.js and PostgreSQL and generates the configuration on first use.

```sh
git clone https://github.com/M7MDRAUF/Booking.git
cd Booking
docker compose up --build -d --wait
docker compose ps -a
```

Open [Explore](http://127.0.0.1:3418/), [My trips](http://127.0.0.1:3418/#trips), [Race lab](http://127.0.0.1:3418/#lab) or the [Hotel portal](http://127.0.0.1:3418/#admin). Expect `setup` to exit with code 0 and `app` and `db` to become healthy.

### Staff access

Run this command in the cloned directory and paste the result into **Staff access code** in the local Hotel portal.

```sh
docker compose exec -T app npm run --silent admin-code
```

Each installation generates its own code. Keep it private. It grants a two-hour staff session for **Pearl Beach Resort** in Dubai. Staff can review the weekly calendar, edit a single night and inspect recent changes. The audit trail records a short identifier for each staff session.

<details>
<summary>Ports, persistence and troubleshooting</summary>

- **Port in use** — Before starting Compose, set `$env:RIHAL_PORT='3482'` in PowerShell or `export RIHAL_PORT=3482` on macOS or Linux. Open [the alternate port](http://127.0.0.1:3482/). Only the web port is published, on loopback.
- **Startup failure** — Inspect `docker compose logs --tail=60 app db setup` locally. Check that Docker is running and that the selected host port is available.
- **Stop and resume** — Run `docker compose down` and later `docker compose up -d --wait`. Keep the `database`, `settings` and `dbinit` volumes together. Removing them can destroy bookings or disconnect the database from its credentials.
- **A different computer** — A clone includes the code and seed data. Bookings, browser cookies and staff credentials stay on the original installation. Docker and native installations also have separate data stores.

</details>

<details>
<summary>Native development with Node.js and PostgreSQL</summary>

Use Node.js 24, npm 10 or later and PostgreSQL 18 with `initdb` and `pg_ctl`. Run as a regular user. If automatic discovery fails, point `PG_BIN` at the directory containing both executables.

```sh
npm ci
npm run dev
```

`npm run dev` starts a private PostgreSQL cluster on port `55483`, builds the static frontend and serves the application at [127.0.0.1:3418](http://127.0.0.1:3418/). Rebuild after frontend edits. To reuse an existing build, run `npm run db` and then `npm start`. For native staff access, run `npm run --silent admin-code` in another terminal. To stop, press Ctrl+C in the server terminal and run `npm run db:stop`.

| Variable | Purpose |
| --- | --- |
| `PORT` | Native HTTP port, default `3418` |
| `RIHAL_DB_PORT` | Native database port, set before the first initialization |
| `RIHAL_HOME` | Separate directory outside the checkout for each installation |
| `PG_BIN` | Path to the PostgreSQL utilities |

The default data directory is `%LOCALAPPDATA%\.rihal-stays` on Windows and `~/.rihal-stays` on macOS and Linux. Native development uses the initialization role. Compose provisions a separate application role.

</details>

## Booking rules

- **Inventory** — Each stay reserves one room of a given type for 1–30 nights. Deluxe rooms sleep two and family suites sleep four. Flexible and Saver rates draw from the same inventory. Staff can close a night or restrict departures on a date.
- **Price** — A quote lasts ten minutes. The server stores USD amounts in integer cents, checks each nightly price again at hold time and itemizes the total. The budget filter applies to the whole stay. The displayed nightly average is for comparison.
- **Changes** — A confirmed Flexible stay can be changed or canceled before midnight at the start of arrival day in the hotel's time zone. A confirmed Saver stay is final. A date change needs a fresh availability check and the guest's approval of the total.
- **Local sessions** — A signed, HTTP-only cookie identifies the guest for up to 30 days. Clearing it loses access to that guest's reservations. Legacy cookies get only the remainder of the migration window. Saved hotels use browser storage.
- **Race lab** — Each local session has a separate round. The browser polls every 1.2 seconds and refreshes at expiry. Confirm the winner and choose **Reset demo** to start again locally. The hosted version keeps prior rounds.

## Architecture

Next.js generates static HTML, CSS and JavaScript at build time. A single Node.js process serves those assets and the NestJS API. Only the server talks to PostgreSQL. Keeping the UI and API on one origin also keeps the browser session on one host.

```mermaid
flowchart TD
    accTitle: Local request path and Docker Compose startup
    accDescr: The browser reaches static assets and the API through one server. The API queries PostgreSQL. A setup job prepares both services.
    B["Guest or staff browser"] -->|"HTTP on localhost"| W
    subgraph app["app · Node.js"]
        W["Express"] --> S["Next.js static export"]
        W -->|"/api"| N["NestJS controllers"]
        N --> L["Offers · Bookings · Calendar · Race lab"]
    end
    L -->|"pg connection pool"| D[("db · PostgreSQL 18")]
    I["setup · runs once at startup"] -.->|"read-only app settings"| W
    I -.->|"database initialization"| D
    D --- V["Persistent database volume"]
```

### Technology stack

| Layer | Implementation | Source |
| --- | --- | --- |
| Web | Next.js 16 App Router, React 19, React DOM, TypeScript 7 and CSS. Lucide icons, DM Sans and DM Serif Display via Fontsource. | [Pages](app/page.tsx) · [Layout](app/layout.tsx) · [Export](next.config.mjs) |
| Server | Node.js 24, NestJS 12, Express 5 and `tsx`. Nest uses decorator metadata and RxJS. Zod validates request data. | [Entry point](server/main.ts) · [API](server/api.ts) |
| Request handling | Helmet, a content security policy, `express-rate-limit`, signed cookies, the `cookie` parser and Node.js crypto. | [HTTP layer](server/http.ts) |
| Data | PostgreSQL 18, `pg` connection pooling, parameterized SQL, relational constraints and JSONB offer snapshots. | [Database](server/db.ts) · [Schema](server/schema.sql) |
| Local infrastructure | Docker Compose, a multi-stage Node.js build, PostgreSQL Alpine, generated credentials, named volumes and health checks. | [Compose](compose.yaml) · [Dockerfile](Dockerfile) · [Bootstrap](docker/init.mjs) |
| Testing | Vitest, Node's test runner, V8 coverage, Playwright, Chromium and axe-core. | [Test suites](tests) · [Browser configuration](playwright.config.ts) |
| Code quality | TypeScript compiler, ESLint, Oxlint, Prettier and npm audit. | [Scripts and versions](package.json) · [Lockfile](package-lock.json) |
| Optional SQL lab | Python, Psycopg 3, pytest, coverage.py, Ruff, mypy, Pyright, Bandit, Vulture and pip-audit. | [Lab](lab/hotel_race.py) · [Checks](scripts/check-python.ps1) |

### Hosted infrastructure

The [VPROX deployment](https://booking.vprox.tech/) is a separate adaptation of the [original release](https://github.com/M7MDRAUF/Booking/tree/0a5e4d4e203643b30eb886b2731cd5c33f0ab3bb). The Compose file in this repository starts the local version.

| Concern | Local clone | Hosted demo |
| --- | --- | --- |
| Traffic | The browser connects to a loopback port. | DNS points the booking subdomain to an Ubuntu VPS on Hostinger. Caddy terminates HTTPS and forwards requests over a Docker network. Vercel serves the [project gallery](https://vprox.tech/#booking). |
| Identity | Signed guest cookie. No Google setup required. | Google Identity Services, ID token verification with `jose` on the server and revocable sessions. Staff still need a separate access code. |
| Storage | PostgreSQL holds reservations. Favorites live in the browser. | Private PostgreSQL service with row-level security, per-account favorites and versioned booking history. |
| Isolation | A session owns its trips and private race. | A Google account owns its trips and private race. Guests share catalog availability across accounts. |

### Inventory model

Each room type at a hotel has one capacity row per date. Each rate plan attaches a price to that row. Selling a Saver stay therefore reduces availability for Flexible stays too. The database stores one line per occupied night so the booking keeps its original price breakdown.

```mermaid
erDiagram
    accTitle: Room inventory and reservations in the local database
    accDescr: Each hotel has room types. Each type has daily inventory and reservations. Rates belong to inventory days. Nightly charges belong to reservations.
    HOTEL ||--o{ ROOM_TYPE : offers
    ROOM_TYPE ||--o{ INVENTORY_DAY : stocks
    INVENTORY_DAY ||--o{ RATE_DAY : prices
    ROOM_TYPE ||--o{ RESERVATION : identifies
    RESERVATION ||--o{ RESERVATION_NIGHT : itemizes
    HOTEL {
        int id PK
        text tz
    }
    ROOM_TYPE {
        int hotel PK, FK
        int kind PK
        int guests
    }
    INVENTORY_DAY {
        int hotel PK
        int kind PK
        date night PK
        int capacity
        int version
    }
    RATE_DAY {
        int hotel PK
        int kind PK
        date night PK
        text plan PK
        int price
    }
    RESERVATION {
        uuid id PK
        int hotel FK
        int kind FK
        text scope
        date arrival
        date departure
        text state
        timestamptz expiry
    }
    RESERVATION_NIGHT {
        uuid booking PK, FK
        date night PK
        int price
    }
```

The diagram shows the inventory relationships and selected columns. The [full schema](server/schema.sql) also stores quotes, idempotency results, booking events and staff sessions.

A stay occupies `[arrival, departure)`. A guest leaving on January 9 frees that night for a new arrival. The server still locks the checkout date to check departure restrictions. The local calendar is seeded through 400 days ahead and extended at startup.

**Model boundary.** Rooms of one type are interchangeable. If a hotel preassigns physical rooms and a guest must stay in the same room, a free room on each night could still mean a different room every night. That case needs a room assignment check across the entire stay.

## Concurrency and retries

### Competing for the last room

A search result can go stale immediately. A quote captures the offered prices without reducing capacity. The [hold transaction](server/booking.ts) locks inventory rows with `SELECT ... FOR UPDATE` in date order, reads the database clock, then runs a [fresh availability query](server/offers.ts). Every night must be open, priced and available.

```mermaid
sequenceDiagram
    accTitle: Two independent guests request the last room
    accDescr: The first transaction locks the shared date and commits a hold. The waiting transaction gets the lock, checks the updated occupancy and returns sold out.
    participant A as Guest A
    participant B as Guest B
    participant API as Booking API
    participant DB as PostgreSQL
    A->>API: Request hold A
    API->>DB: A locks rows in date order
    B->>API: Request hold B
    API->>DB: B waits for a shared row
    API->>DB: A validates, writes and commits
    API-->>A: 201 HELD
    DB-->>API: B acquires the lock
    API->>DB: B reads occupancy again
    DB-->>API: Shared night sold out
    API-->>B: 409 SOLD_OUT
```

Either guest can win. [Read Committed](https://www.postgresql.org/docs/18/transaction-iso.html) gives the query **after** the lock wait a fresh snapshot. A consistent [lock order](https://www.postgresql.org/docs/18/explicit-locking.html) reduces deadlock risk. The tradeoff is extra waiting for popular dates, including adjacent stays that share a checkout row.

The two-guest [Race lab](server/demo.ts) also takes a transaction-scoped advisory lock to serialize a single session's round. The [100-client test](tests/race.ts) exercises the regular hold endpoint with independent sessions.

### Reservation lifecycle

```mermaid
stateDiagram-v2
    accTitle: Reservation lifecycle
    accDescr: A hold can expire, be canceled or become a confirmed stay. Eligible confirmed stays can be rescheduled or canceled.
    [*] --> HELD : All nights available
    HELD --> EXPIRED : Deadline reached
    HELD --> CANCELLED : Release
    HELD --> CONFIRMED : Confirm before expiry
    CONFIRMED --> CONFIRMED : Reschedule
    CONFIRMED --> CANCELLED : Cancel
```

- **Retry** — The [idempotency handler](server/booking.ts) records the request input and result under `(owner, operation, key)` in the same transaction as the booking change. If the reply is lost after commit, a matching retry returns the stored reference. Reusing that key with different input returns `409 KEY_REUSED`.
- **Expiry** — Availability counts confirmed stays and unexpired holds. An expired hold stops occupying capacity even if the stored state still reads `HELD`. The guest view derives `EXPIRED` from the database clock. A late confirmation returns `410 HOLD_EXPIRED`.
- **Date changes** — The server locks the union of old and new dates, excludes the current booking from occupancy and checks the reviewed total. A failed change rolls back, leaving the original stay intact.
- **Staff edits** — A [calendar update](server/admin.ts) checks the expected version under a row lock. A stale edit returns `409 STALE`. Reducing capacity below current occupancy returns `409 CAPACITY`.

### Reproduce the race

From a native installation with dependencies and the static build in place, run the two scenarios on a disposable checkout.

```sh
npm run db
npm run race
npm run db:stop
```

| [Recorded local run](docs/http-result.json) | Concurrent requests | Holds | Sold out | Technical errors | Stored stays |
| --- | ---: | ---: | ---: | ---: | ---: |
| Identical three-night stays | 100 | 1 | 99 | 0 | 1 |
| Two three-night ranges sharing one night | 100 | 1 | 99 | 0 | 1 |

The [test harness](tests/race.ts) first obtains 100 quotes in separate sessions. It holds a lock on the shared night until PostgreSQL reports 100 waiting requests, then releases the lock. Each run checks the winning row, all three nightly records and a denied confirmation by a different guest. The winner holds the room temporarily. Confirmation is a separate action.

This measures correctness under contention on loopback. The harness raises the pool limit from 24 to 108 and deliberately blocks the requests, so the recorded timings cannot predict production throughput.

## HTTP API

The local UI and API share an origin. Send `X-Rihal: web`, keep the session cookie and use `Content-Type: application/json` for JSON bodies. For a hold, confirmation, modification or cancellation, send an `Idempotency-Key` of 8–128 characters. Reuse it only when retrying the same operation with the same input.

| Method and path | Behavior |
| --- | --- |
| `GET /api/init` | Establish the guest session and return six public hotels. |
| `GET /api/offers` | Supply `arrival`, `departure` as ISO dates and `guests`. The browser filters the results by destination, amenities and budget. |
| `POST /api/quotes` | Submit `hotel`, `kind`, `plan` (`flex` or `saver`), `arrival`, `departure` and `guests`. Receive a priced quote and expiry. |
| `POST /api/holds` | Submit the quote `id` to request a 30-second hold. |
| `GET /api/reservations` | List stays for the current guest. |
| `POST /api/reservations/{id}/confirm` or `/cancel` | Confirm or cancel an eligible reservation. |
| `POST /api/reservations/{id}/preview` or `/modify` | Preview new dates. Submit both dates and the reviewed `total` in cents to modify. |
| `POST /api/admin/login` or `/logout` | Start or end the local staff session. |
| `GET /api/admin/1/calendar` | Read a week by `day` and room `kind`. |
| `PATCH /api/admin/1/calendar` | Update one night with its expected `version`. |
| `GET /api/demo` | Return the private race and recent attempts. |
| `POST /api/demo/attempt/{side}` | Attempt the stay for side `A` or `B`. |
| `POST /api/demo/finish/{op}` | Send the active reservation `id` to `confirm` or `reset` a local round. A stale ID cannot change a newer race. |

See the [HTTP tests](tests/http.test.ts) and the [guest](server/api.ts), [staff](server/admin.ts) and [race](server/demo.ts) controllers for executable examples and validation rules.

## Verification

From a native checkout with the Node.js and PostgreSQL prerequisites above, run the following commands. Use an isolated installation for testing and keep port `3419` free.

```sh
npm ci
npm ci --prefix tools/lint
npx playwright install chromium
npm run verify
```

This runs the [verification pipeline](package.json), including formatting, linting, type checking, unit tests, database and HTTP tests, the static build, Chromium journeys, the concurrency test and both npm dependency audits. The race test rewrites [the local HTTP report](docs/http-result.json) after both scenarios pass. Use a disposable checkout to keep the tracked report unchanged. Run `npm run db:stop` when finished with the native database.

<details>
<summary>Optional Python and PostgreSQL experiment</summary>

The [Python lab](lab/hotel_race.py) runs a separate SQL experiment using a temporary PostgreSQL cluster. It is independent of the web application. With uv, Python 3.13 and the PostgreSQL utilities installed, use PowerShell on Windows.

```powershell
uv venv --python 3.13 .venv
uv pip install --python .venv/Scripts/python.exe -r lab/requirements-dev.txt
.\.venv\Scripts\ruff.exe format --check .
.\scripts\check-python.ps1
uv run --python 3.13 lab/hotel_race.py
```

The [SQL result](lab/result.json) and the [HTTP result](docs/http-result.json) measure different paths. The Python checks and editor diagnostics are optional for running the site.

</details>

## Project notes

[Verification data](docs/checks.json) · [Editor checks](docs/vscode-checks.json) · [Photo credits](docs/photos.md)

The original engineering notes are in Arabic. See the [implementation plan](docs/hotel-plan.md), [inventory decision](docs/adr/0001-hotel-inventory.md), [runtime decision](docs/adr/0002-runtime.md), [verification history](docs/verification.md), and [glossary](GLOSSARY.md).
