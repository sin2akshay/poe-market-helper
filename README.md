<div align="center">

<a href="https://sin2akshay.github.io/poe-market-helper/"><img src="docs/screenshots/banner.webp" alt="PoE2 Economy Tracker: currency and unique prices, price history and flip ideas for Path of Exile 2" width="100%"></a>

<br>

[![Open the dashboard](https://img.shields.io/badge/Open_the_dashboard-ffb13e?style=for-the-badge)](https://sin2akshay.github.io/poe-market-helper/)

[![Data and deploy](https://github.com/sin2akshay/poe-market-helper/actions/workflows/pages.yml/badge.svg)](https://github.com/sin2akshay/poe-market-helper/actions/workflows/pages.yml)
![Last commit](https://img.shields.io/github/last-commit/sin2akshay/poe-market-helper?color=ffb13e)
![Node](https://img.shields.io/badge/Node-24+-5FA04E?logo=nodedotjs&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node:sqlite-003B57?logo=sqlite&logoColor=white)

[Features](#-whats-inside) · [How it works](#%EF%B8%8F-how-it-works) · [Quick start](#-quick-start) · [Development](docs/development.md) · [Changelog](CHANGELOG.md)

</div>

---

**PoE2 Economy Tracker** snapshots currency exchange rates and unique item prices from [poe.ninja](https://poe.ninja), keeps the history, and points out what is moving and what might be worth flipping.

<div align="center">
<a href="https://sin2akshay.github.io/poe-market-helper/"><img src="docs/screenshots/overview.webp" alt="Overview with divine rate, market breadth, top gainers and losers" width="100%"></a>
</div>

## ✨ What's inside

### 📈 Price history for everything

Click any currency or unique to chart it over 24 hours, 7 days, 30 days or all stored snapshots.

<img src="docs/screenshots/history.webp" alt="Chaos Orb price history chart above the currency table" width="100%">

<table>
<tr>
<td width="50%" valign="top">

### <img src="data/assets/bec83169b2973963.png" width="22" alt=""> Currency
Value, volume, best trading pair and trend, priced in Exalted, Chaos or Divine.

<img src="docs/screenshots/currency.webp" alt="Currency table with sparklines">

</td>
<td width="50%" valign="top">

### 🗡️ Unique items
Filter by category and listing count, or search across everything.

<img src="docs/screenshots/items.webp" alt="Unique items table with listings and trends">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔁 Flip finder
Gaps between what an item fetches in different currencies, plus churn, liquid flips and snipes.

<img src="docs/screenshots/flips.webp" alt="Flip finder listing cross-currency gaps">

</td>
<td width="50%" valign="top">

### 📖 Guide
Money-making strategies tied to the signals on the dashboard, with the risk of each.

<img src="docs/screenshots/guide.webp" alt="Guide page with strategies">

</td>
</tr>
</table>

<sub>Screenshots are a snapshot from 1 January 2027. The dashboard shows current prices.</sub>

## ⚙️ How it works

<img src="docs/screenshots/flow.webp" alt="poe.ninja prices are ingested into SQLite, then either served locally or exported as JSON for the GitHub Pages dashboard" width="100%">

- **No backend to host.** GitHub Actions ingests prices every hour, exports JSON and publishes the dashboard to GitHub Pages.
- **No runtime dependencies locally.** The ingest and server use native TypeScript, `node:sqlite` and `node:http`.
- **History stays small in git.** The database lives as one force-pushed commit on the `data` branch, trimmed to 14 days.

## 🚀 Quick start

You need Node.js 24 or newer.

```sh
git clone https://github.com/sin2akshay/poe-market-helper.git
cd poe-market-helper
npm run ingest              # take a price snapshot
npm run fetch-assets        # download item icons
(cd web && npm install)     # dashboard dependencies
npm run build:web
npm start                   # http://localhost:4300
```

| Command | What it does |
| --- | --- |
| `npm run ingest` | Add one snapshot. History builds up with each run |
| `npm run query` | Quick report in the terminal |
| `npm run server` + `npm run dev:web` | API and hot-reloading frontend, in two terminals |
| `npm test` | Test the data logic |

## ⚠️ Good to know

- The Flip finder is a **heuristic**, not an order book. It works from poe.ninja's aggregate figures, so check the in-game exchange before trading.
- Prices are only as fresh as the last run. The header shows their age and turns red after 2 hours.
- It follows the current softcore challenge league.

## 📚 Documentation

| Read | For |
| --- | --- |
| [Development](docs/development.md) | Hosted workflow, REST API, project layout, tests |
| [Implementation](docs/10-implementation.md) | Architecture, database schema and query rules |
| [Research notes](docs/README.md) | GGG's developer API and the PoE2 market data landscape |
| [Changelog](CHANGELOG.md) | What changed and when |

## ⚖️ Copyright

© Akshay Kumar. All rights reserved. The code and writing here are public to read, not to copy or reuse without permission. Game art and data, price data and libraries belong to their own owners. This is a fan-made tool, not affiliated with or endorsed by Grinding Gear Games. See [LICENSE](LICENSE).
