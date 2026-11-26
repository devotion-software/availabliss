# Availabliss

Find the time that works for everyone. Connect your calendars (or mark busy
times by hand), create a group, say what you're looking for (a weekend, an
evening from 6, two hours on a weekday, school holidays only …) and Availabliss
highlights the dates where everyone is free. Propose one, everyone accepts, and
it lands in your calendar with one tap.

| Part | Stack | Folder |
| ---- | ----- | ------ |
| Web app + JSON API | SvelteKit 3 (Svelte 5), Better Auth, Drizzle ORM, MariaDB, Redis, Bun | [`web/`](web/) |
| iOS app | SwiftUI, EventKit, APNs (XcodeGen project) | [`ios/`](ios/) |
| Android app | Kotlin, Jetpack Compose, CalendarContract, FCM | [`android/`](android/) |
| Docs | API contract, design system, signed-off design concept, [feature checklist](docs/FEATURE_CHECKLIST.md), [error monitoring](docs/SENTRY.md), [moderation](docs/MODERATION.md) | [`docs/`](docs/) |

## Getting started (web + API)

Prerequisites: [Bun](https://bun.sh) ≥ 1.3 and Docker.

```bash
make setup     # web/.env from the example, bun install, MariaDB + Redis + Mailpit, migrations
make dev       # http://localhost:5190
```

Sign in with any email address: the one-time code is caught by Mailpit at
<http://localhost:8027>. Google, Apple and Microsoft sign-in / calendars need
the credentials described in [`web/.env.example`](web/.env.example).

Run `make help` for every task. The useful ones:

| Command | What it does |
| ------- | ------------ |
| `make dev` | Web app + API with hot reload |
| `make test` | Unit tests (no database needed) |
| `make test-integration` | Service tests against the dev database (`DATABASE_URL`); they create and delete their own users and groups |
| `make smoke` | End-to-end API test against the running dev server |
| `make e2e` | Browser tests (Playwright): sign up, create a group, invite, propose and accept; block time in My time |
| `make seed-demo` / `make clean-demo` | Create / delete demo users, groups, busy time and chat to explore the apps |
| `make apple-secret KEY=AuthKey_….p8 CLIENT_ID=<Services ID>` | Make `APPLE_CLIENT_SECRET` for Sign in with Apple (expires after 6 months; `TEAM_ID` defaults to `APPLE_TEAM_ID`) |
| `make check` | Type-check |
| `make lint` / `make format` | Check / fix formatting and lint: Prettier + ESLint for the web (`web/.prettierrc`, `web/eslint.config.js`), ktlint via Spotless for Android (`android/.editorconfig`). CI runs the same checks |
| `make openapi` | Regenerate [`docs/openapi.json`](docs/openapi.json) from `web/src/lib/api-contract.ts` after changing an endpoint (generated: don't edit it by hand) |
| `make db-generate` / `make db-migrate` | Create / apply a migration after schema changes |
| `make school-holidays FILE=…csv` | Import school holiday dates per local authority |
| `make docker-build` / `make docker-run` | Build and run the production image |
| `make ios-open` / `make ios-build` | Generate and open the Xcode project / build for the simulator |
| `make ios-uitest` | Sign in on the simulator as the demo user and tour every main screen (XCUITest) |
| `make android-build` / `make android-test` | Build the Android debug APK / run its unit tests |
| `make android-tour` | Sign in on the emulator as the demo user and tour every main screen |

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main`
and every pull request, and only builds the platforms a change touches:

| Job | Runs |
| --- | ---- |
| Web | lint (Prettier + ESLint), type-check, `docs/openapi.json` is up to date, unit tests with coverage (one fails when a route isn't in the API contract) |
| Smoke | the production build (the only web build in CI); DB integration tests against MariaDB; the server in production mode with Redis + Mailpit; Redis integration tests; then `scripts/smoke.ts` end to end |
| Docker | builds the Coolify image |
| Android | lint (ktlint via Spotless), unit tests and the debug APK |
| iOS | XcodeGen + a simulator build |

## How it fits together

- **One API for every client.** The SvelteKit app serves the web UI and
  `/api/v1` ([guide](docs/API.md); [OpenAPI 3.1](docs/openapi.json), generated from
  `web/src/lib/api-contract.ts`, browsable at http://localhost:5190/dev/api-docs while `make dev` runs). The web uses a session cookie; the native
  apps send `Authorization: Bearer <token>` (Better Auth `bearer` plugin).
- **Privacy.** Only busy *time ranges* are stored: Google, Microsoft and CalDAV
  read start/end, transparency and the user's own response only (never titles;
  events are matched by a hash of their id), and native apps upload ranges from
  on-device calendars. Labels on manual blocks are private to their owner.
  Calendar credentials are encrypted at rest (AES-256-GCM, `SECRETS_KEY`).
- **Calendar sync** (`web/src/lib/server/calendars/`) keeps busy time from a week
  back to at least three years ahead, further when a group searches further out
  (up to ten). Syncs only move what changed: Google lists events updated since the
  last sync, CalDAV calendars whose change tag hasn't moved are skipped, and
  Outlook (no per-calendar change feed) re-reads the next six months every sync
  and the rest daily. Writes are diffs, so an unchanged calendar writes nothing.
  Phones read as far ahead as the server asks and upload in fixed 180-day ranges,
  re-sending only ranges that changed. When someone's calendars stop short of the
  dates on screen, the group calendar says so ("Sam's calendar is only checked up
  to 4 Mar 2029").
  Google and Outlook calendars also send change notifications (Google
  `events.watch` channels, Microsoft Graph subscriptions, renewed before they
  lapse) to `/api/v1/calendars/push/:provider`, so an edit syncs within seconds
  and those connections are only polled every six hours as a backstop. This needs
  a public HTTPS URL (`CALENDAR_PUSH_URL`, defaulting to `BETTER_AUTH_URL`); in
  plain-HTTP dev everything falls back to polling. iCloud has no push for third
  parties, so every two minutes each CalDAV account's change tags are read (one
  request for all its calendars) and a full sync runs only when one moved; full
  syncs are then a six-hourly backstop.
- **Availability engine** (`web/src/lib/server/availability/`) is pure and unit
  tested: it expands a group's requirement into candidate slots, checks every
  synced member is free, and returns per-day states (hidden / busy / free /
  match) plus which weekday columns are worth drawing.
- **Live updates** stream over Server-Sent Events (`/api/v1/live`), fanned out
  across instances by Redis pub/sub; native apps also get APNs / FCM pushes.
- **Holidays.** Bank holidays come from [Nager.Date](https://date.nager.at)
  (cached in the database). School holidays come from the `school_holidays`
  table (import a CSV per local authority) or ranges a group enters itself.

## Deploying (Coolify)

The root [`Dockerfile`](Dockerfile) builds the web app in two stages: Bun
builds, a slim Node image runs `scripts/migrate.js` and then the server on port
3000. In Coolify:

1. New resource → this repository → **Dockerfile** build pack (base directory `/`).
2. Add a MariaDB database and set `DATABASE_URL`.
3. Add a Redis database and set `REDIS_URL`.
4. Set the environment variables from `web/.env.example`, at minimum
   `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the public URL), `SECRETS_KEY`,
   `RESEND_API_KEY` and `EMAIL_FROM`.
5. Health check: `GET /api/v1/health`. It's 503 when the database doesn't answer and
   also reports `db: ok | down` and `redis: ok | down | off`.

Shared state lives in Redis ([`web/src/lib/server/redis.ts`](web/src/lib/server/redis.ts)):
live updates fan out over pub/sub, native sign-in hand-off codes and rate-limit
counters are expiring keys, and a lock stops every instance running the
background calendar sync at once. Instances are stateless, so you can run more
than one. Without `REDIS_URL` the app falls back to in-memory state, which only
works with a single instance. If Redis is configured but unreachable, commands fail
fast and the same in-memory fallback stands in until it reconnects (the health
check reports `redis: down`), so an outage degrades multi-instance features
instead of stalling every request.
