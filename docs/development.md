# Development

How the tracker is put together and how the hosted version runs. Paths are from the repo root. The overview is in the [README](../README.md); the schema and query details are in [10-implementation.md](10-implementation.md).

## 🌐 Hosted version (GitHub Pages)

The dashboard is also published as a static site, refreshed hourly by
[`.github/workflows/pages.yml`](../.github/workflows/pages.yml):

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

Everything lives in [`.github/workflows/pages.yml`](../.github/workflows/pages.yml).

**When it runs:** every hour, started by [`price-timer.yml`](../.github/workflows/price-timer.yml) once the last run is an hour old, on every push to `master`, and on demand via **Actions → Update data and deploy to GitHub Pages → Run workflow**. Runs never overlap (`concurrency: pages`).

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

See [docs/10-implementation.md](10-implementation.md) for the full schema and query semantics.

## 🔄 Data Flow

1. `npm run ingest` → hits every configured poe.ninja category, inserts one row per line item into `currency_snapshots` / `item_snapshots`, all stamped with the same `fetched_at` timestamp.
2. Each run **adds** to history — nothing is overwritten. Re-run hourly to build meaningful time series.
3. `server.ts` reads the latest snapshot for current views, and full time series across all snapshots for history.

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
│   ├── assets/             # game icons (currency + items) + manifest.json
│   └── *.sqlite            # Database files (gitignored)
├── docs/                   # Full research & implementation docs
└── package.json
```

## What each file does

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

## 🧪 Tests

```sh
npm test                 # data logic (node:test)
cd web && npm test       # Angular tests (Karma + Jasmine, headless Chrome)
```
