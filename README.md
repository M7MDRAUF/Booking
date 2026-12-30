# Rihal · Hotel Booking System

[Live demo](https://booking.vprox.tech/) · [Race lab](https://booking.vprox.tech/#lab) · [Run locally](#quick-start) · [HTTP API](#http-api) · [Verification](#verification)

Two guests want the last room. One checks in on January 6 and leaves on January 9. The other checks in on January 8 and leaves on January 11. **Only the night of January 8 overlaps.** Rihal lets you send both requests, watch one guest hold the room for 30 seconds and see what happens when that hold expires.

The application also supports regular bookings at six fictional hotels. Guests can compare rates, book a stay and manage their trips. Staff can adjust prices, availability and departure restrictions. No payments are collected and no real rooms are reserved.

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

The original engineering notes are in Arabic. See the [implementation plan](docs/hotel-plan.md), [inventory decision](docs/adr/0001-hotel-inventory.md), [runtime decision](docs/adr/0002-runtime.md), [verification history](docs/verification.md), [interview guide](docs/interview-guide.md), [portfolio notes](docs/portfolio.md) and [glossary](GLOSSARY.md).
