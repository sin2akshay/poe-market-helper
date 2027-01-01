# <img src="data/assets/bec83169b2973963.png" width="32" height="32" alt="Divine"/> PoE2 Economy Tracker

Personal ingestion pipeline and dashboard for **Path of Exile 2** economy data.
Snapshots currency exchange rates and unique-item valuations from
[poe.ninja](https://poe.ninja)'s PoE2 economy API into a local SQLite database,
surfaces trends and flip opportunities through a rich Angular dashboard.

> Built on extensive research into GGG's official developer API, poe.ninja's
> data model, and the PoE2 tooling ecosystem — see [docs/](docs/README.md).

---

## 🏗 Architecture

```mermaid
flowchart LR
    PN[poe.ninja PoE2 API] -->|src/poeninja/client.ts| INGEST[src/ingest.ts]
    INGEST --> DB[(data/poe2-economy.sqlite)]
    DB -->|src/db.ts| SERVER[src/server.ts<br/>REST API :4300]
    SERVER -->|JSON /api/*| ANGULAR[Angular 22 SPA]
    SERVER -->|static| ANGULAR
```

- **Backend**: Zero-dependency Node 24 — native TypeScript execution, `node:sqlite`, `node:http`. No build step, no ORM, no framework.
- **Frontend**: Angular 22 standalone components with signal inputs/outputs, `effect()`, `inject()`, and `takeUntilDestroyed()`. Chart.js hand-wrapped (no `ng2-charts`).
- **Database**: Single SQLite file tracking every snapshot ever taken — two tables, 14 currency types, 9 unique-item categories.

## 🌐 Hosted version (GitHub Pages)

The dashboard is also published as a static site, refreshed hourly by
[`.github/workflows/pages.yml`](.github/workflows/pages.yml):

**https://sin2akshay.github.io/poe-market-helper/**

GitHub Pages can't run the Node server or SQLite, so the workflow does the
server's job ahead of time:

1. Restores the price-history database from the `data` branch (one
   force-pushed commit holding `poe2-economy.sqlite.gz`, so the repo doesn't grow).
2. `npm run ingest` takes a fresh poe.ninja snapshot, `npm run prune` keeps
   14 days of history, and `npm run export:static` writes JSON files
   (`web/public/data/`) for the latest snapshot plus per-item history.
3. Builds the Angular app with the `static` configuration, which swaps
   `ApiService` for `static-api.service.ts`. That service reads the JSON files
   and does the sort/filter/Flip Finder logic in the browser.
4. Deploys the result to Pages.

Data is only as fresh as the last run and poe.ninja's own refresh, so the
header shows the data's age and turns red after 2 hours. To build the Pages version locally:

```sh
npm run ingest && npm run export:static
cp -r data/assets web/public/assets
cd web && npx ng build --configuration static --base-href /poe-market-helper/
# output: web/dist/web/browser
```

One-time setup: repo **Settings → Pages → Build and deployment → Source:
GitHub Actions**. Scheduled workflows are paused by GitHub after 60 days
without repo activity; re-enable under the Actions tab if that happens.

### How the scheduled workflow works

Everything lives in [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

**When it runs:** every hour, started by [`price-timer.yml`](.github/workflows/price-timer.yml) once the last run is an hour old, on every push to `master`, and on demand via **Actions → Update data and deploy to GitHub Pages → Run workflow**. Runs never overlap (`concurrency: pages`).

**The timer:** GitHub ran the hourly cron 4 to 8 hours late, so `price-timer.yml` waits on a runner, starts the update and then starts its own next run. The cron lines in both workflows are only backups. To stop hourly updates, disable **Price update timer** under the Actions tab.

**What each run does, in order:**

| # | Step | What happens |
|---|---|---|
| 1 | Restore history | Pulls `poe2-economy.sqlite.gz` (and any extra icons) from the `data` branch. First ever run starts empty. |
| 2 | Ingest | `npm run ingest` adds one poe.ninja snapshot to the database. |
| 3 | Fetch icons | `npm run fetch-assets` checks the latest snapshot for items with no icon. If nothing is missing it exits without any network calls, which is almost every run, since new items only arrive with a new league. When something is missing it downloads it (trade-site metadata first, poe.ninja's own image as fallback). |
| 4 | Prune | `npm run prune` keeps 14 days of history and sparklines for the latest snapshot only. |
| 5 | Save history | Force-pushes the database (gzipped, about 150 KB per snapshot) plus any newly downloaded icons as a single commit on the `data` branch, so the repo history does not grow. |
| 6 | Export + build | `npm run export:static` writes the JSON files; Angular is built with the `static` configuration. |
| 7 | Deploy | Uploads the site and publishes it to GitHub Pages. |

**Where to look:** the **Actions** tab lists every run with per-step logs (a red step 3 does not stop the deploy, icons are optional). The `data` branch holds the price history. The live data timestamp is shown on the Overview page ("updated …").

**New league:** nothing to do. Item icons are picked up automatically by step 3. If the league name changes, history charts restart for the new league (history is filtered per league).

## 🚀 Quick Start

**Requirements**: Node.js 24+

```sh
# 1. Ingest your first snapshot (poe.ninja refreshes ~hourly)
npm run ingest

# 2. Download item/currency icons (re-run after new leagues)
npm run fetch-assets

# 3. Build & launch the dashboard
npm run build:web
npm start                # → http://localhost:4300
```

```sh
# For frontend dev with hot reload:
npm run server           # terminal 1
npm run dev:web          # terminal 2 (proxies /api → :4300)

# Quick CLI report without the browser:
npm run query
```

## 📊 Dashboard

Five views at `http://localhost:4300`:

| View | Purpose |
|---|---|
| **Guide** | 8 researched money-making strategies tied directly to dashboard signals, plus a pre-flip checklist and signals reference |
| **Overview** | Market pulse: divine exchange rate & trend, market breadth, top gainers/losers, volume leaders, volatility ranking, category heat |
| **Currency** | Sortable table of all 14 currency types with inline sparklines and orb icons on prices, click-through to full history charts |
| **Unique Items** | Same, filterable by category and listing count, with search across all items |
| **Flip Finder** | Cross-currency gaps (100+ divine of volume by default; gaps over 50% are marked "check" and listed last), high-volume currency churn, liquid item flipping and scarce-item sniping |

A global toggle <img src="data/assets/b21e146bc9418724.png" width="24" height="24" alt="Exalted"/> **Exalted** / <img src="data/assets/0ae4bab06320fc9e.png" width="24" height="24" alt="Chaos"/> **Chaos** / <img src="data/assets/bec83169b2973963.png" width="24" height="24" alt="Divine"/> **Divine** switches display denomination
everywhere — values are stored in divine, rates are derived from the snapshot
itself. Smart precision adapts from thousands-separated integers down to 2
significant figures for sub-0.01 values.

## 🔌 API Reference

All endpoints are `GET`, CORS-open, JSON. No auth — localhost-only.

| Endpoint | Key params | Description |
|---|---|---|
| `/api/meta` | — | League name, category lists for UI filters |
| `/api/summary` | — | Latest snapshot stats, divine rates, row counts |
| `/api/currency` | `type?`, `fetchedAt?` | All currencies for a category, with parsed sparklines |
| `/api/currency/history` | `id` | Full time series for one currency across all snapshots |
| `/api/items` | `type?`, `sort?`, `dir?`, `limit?`, `maxListings?` | Unique items, sortable & filterable |
| `/api/items/history` | `id` | Full time series for one item |
| `/api/flips` | `minChange?`, `maxListings?`, `minVolume?`, `limit?` | Three flip-discovery strategies (see dashboard) |
| `/api/insights` | `fetchedAt?` | Derived analytics: rates, breadth, volatility, gainers/losers, volume leaders, category pulse |

See [docs/10-implementation.md](docs/10-implementation.md) for the full schema and query semantics.

## 📁 Project Structure

```
poe/
├── src/
│   ├── ingest.ts          # poe.ninja → SQLite snapshot pipeline
│   ├── server.ts           # REST API + static dashboard server
│   ├── db.ts               # SQLite read helpers
│   ├── config.ts           # League, categories, poe.ninja endpoints
│   ├── fetch-assets.ts     # Icon downloader (trade-site static metadata)
│   ├── query.ts            # CLI report
│   └── poeninja/           # poe.ninja API client + types
├── web/                    # Angular 22 dashboard
│   └── src/app/
│       ├── core/           # API service, models, denomination service, pipe
│       ├── pages/          # overview, currency, items, flips, guide
│       └── shared/         # Chart components, range picker
├── data/
│   ├── assets/             # 1,079 game icons (currency + items) + manifest.json
│   └── *.sqlite            # Database files (gitignored)
├── docs/                   # Full research & implementation docs
└── package.json
```

## 🔄 Data Flow

1. `npm run ingest` → hits every configured poe.ninja category, inserts one row per line item into `currency_snapshots` / `item_snapshots`, all stamped with the same `fetched_at` timestamp.
2. Each run **adds** to history — nothing is overwritten. Re-run hourly to build meaningful time series.
3. `server.ts` reads the latest snapshot for current views, and full time series across all snapshots for history.

## ⚠️ Limitations

- **Flip Finder is a heuristic**, not a real order book. It uses poe.ninja's aggregate data (listing counts, price trends) — it can't see bid/ask spreads. See [docs/09-community-flip-tool-strategy-notes.md](docs/09-community-flip-tool-strategy-notes.md) for how this compares to a certain community flip tool with live spread data.
- **Scheduling** — locally, ingest is manual (history only accumulates when you run it). The hosted site is refreshed by GitHub Actions hourly and keeps 14 days of history.
- **Single league** — auto-picks the current softcore challenge league.
- **`node:sqlite` is experimental** — stable for this use case, but a Node upgrade could change its API.

## 🧪 Tests

```sh
cd web && npm test
```

67 unit tests covering services, pipes, shared components, and page components.
Runs via Karma + Jasmine in headless Chrome.

## 📚 Further Reading

- [docs/README.md](docs/README.md) — Full developer knowledge base from GGG's official docs
- [docs/08-poe2-market-data-landscape.md](docs/08-poe2-market-data-landscape.md) — Why poe.ninja, what else exists
- [docs/09-community-flip-tool-strategy-notes.md](docs/09-community-flip-tool-strategy-notes.md) — comparison with a certain community flip tool & its live-spread methodology
- [docs/10-implementation.md](docs/10-implementation.md) — Full architecture, DB schema, and API reference

Re-run `npm run build:web` after pulling changes to `web/`. For active
frontend development with hot reload instead, run `npm run server` in one
terminal and `npm run dev:web` in another (proxies `/api` to the server).

## Project layout

- `src/config.ts` — league selection, which economy categories to pull, User-Agent
- `src/poeninja/` — typed client for `poe.ninja/poe2/api/economy` (leagues,
  currency exchange overview, unique-item stash overview)
- `src/db.ts` — SQLite schema (`currency_snapshots`, `item_snapshots`), inserts, and read queries
- `src/ingest.ts` — pulls one full snapshot across all configured categories
- `src/query.ts` — example report over the latest snapshot
- `src/server.ts` — REST API (`/api/summary`, `/api/currency`, `/api/items`,
  `/api/flips`, plus `/history` variants) and static file server for the built
  Angular app
- `src/export-static.ts`, `src/prune.ts` — static-site JSON export and history pruning used by the Pages workflow
- `src/enrich.ts` — icon/sparkline enrichment shared by the server and the exporter
- `web/` — Angular 22 dashboard (standalone components, Chart.js for charts)

## Status / roadmap

This currently only uses poe.ninja's unofficial (but documented, tolerated)
economy API — no OAuth app registration needed. See
[docs/08-poe2-market-data-landscape.md](docs/08-poe2-market-data-landscape.md)
for the phased plan: official GGG Currency Exchange API is a possible future
addition (needs an approved OAuth app from GGG), and true live-listing flip
detection would need trade2-level data, which is intentionally out of scope
for now.

## ⚖️ Copyright

© Akshay Kumar. All rights reserved. The code and writing here are public to read, not to copy or reuse without permission. Game art and data, price data and libraries belong to their own owners. This is a fan-made tool, not affiliated with or endorsed by Grinding Gear Games. See [LICENSE](LICENSE).
