// Exports the latest snapshot (+ per-item history) as static JSON so the
// Angular dashboard can be hosted on GitHub Pages with no server.
//
//   node --experimental-sqlite src/export-static.ts [outDir]   (default web/public/data)
//
// Layout (all paths relative to outDir):
//   meta.json, summary.json, insights.json
//   currency/all.json, currency/<Type>.json      -> { fetchedAt, type, lines }
//   items/all.json,    items/<Type>.json         -> { fetchedAt, type, lines }  (unfiltered; the UI sorts/filters)
//   history/currency/<key>.json, history/items/<key>.json -> { itemId, points }
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, GAME } from "./config.ts";
import { createEnricher } from "./enrich.ts";
import { historyKey } from "./history-key.ts";
import { computeRecipeFlips } from "./recipes.ts";
import { getSignalIndex, withSignals } from "./signals.ts";
import {
  openDb,
  getLatestFetchedAt,
  getSummary,
  getCurrencySnapshot,
  getCurrencyHistory,
  getItemSnapshot,
  getItemHistory,
  getRates,
  getInsights,
  getPairs,
} from "./db.ts";

const outDir = resolve(process.argv[2] ?? fileURLToPath(new URL("../web/public/data", import.meta.url)));
const assetsDir = fileURLToPath(new URL("../data/assets", import.meta.url));

const db = openDb();
const fetchedAt = getLatestFetchedAt(db);
const summary = getSummary(db);
if (fetchedAt === null || !summary) {
  console.error("No data in the database - run `npm run ingest` first.");
  process.exit(1);
}
const league = summary.league ?? undefined;
// Relative icon URLs so the site works under any base path (/poe-market-helper/).
const enrichers = createEnricher(assetsDir, "assets/");
// Drop the raw sparkline_json string: the parsed `sparkline` array replaces it.
const slim = <T extends { sparkline_json?: unknown }>(l: T) => {
  const { sparkline_json: _drop, ...rest } = l;
  return rest;
};
const signalIndex = getSignalIndex(db, fetchedAt, league);
const enrichCurrency = (l: any) => slim(withSignals(enrichers.enrichCurrency(l), "currency", signalIndex.currency));
const enrichItem = (l: any) => slim(withSignals(enrichers.enrichItem(l), "item", signalIndex.items));

rmSync(outDir, { recursive: true, force: true });
function write(rel: string, body: unknown) {
  const file = join(outDir, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(body));
}

write("meta.json", {
  game: { id: GAME.id, name: GAME.name },
  league: league ?? CONFIG.league,
  currencyExchangeTypes: CONFIG.currencyExchangeTypes,
  stashItemTypes: CONFIG.stashItemTypes,
});
write("summary.json", { ...summary, ...getRates(db, fetchedAt), game: { id: GAME.id, name: GAME.name } });

const insights = getInsights(db, fetchedAt, league);
write("insights.json", {
  ...insights,
  gainers: insights.gainers.map(enrichCurrency),
  losers: insights.losers.map(enrichCurrency),
  volumeLeaders: insights.volumeLeaders.map(enrichCurrency),
  mostVolatile: insights.mostVolatile.map(enrichCurrency),
  itemGainers: (insights.itemGainers as any[]).map(enrichItem),
  itemLosers: (insights.itemLosers as any[]).map(enrichItem),
});

const exPerDiv = getRates(db, fetchedAt).exaltedPerDivine;
write("recipes.json", {
  fetchedAt,
  recipes: computeRecipeFlips(getCurrencySnapshot(db, { fetchedAt }).map(enrichCurrency) as any[], {
    // Hide margins under 5 exalted: not worth the manual bench work.
    minProfit: exPerDiv ? 5 / exPerDiv : 0,
  }),
});

const currencyById = new Map(
  getCurrencySnapshot(db, { fetchedAt }).map((l) => [l.item_id, enrichers.enrichCurrency(l)]),
);
write("pairs.json", {
  fetchedAt,
  rates: getRates(db, fetchedAt),
  items: getPairs(db, fetchedAt).map((p) => {
    const c: any = currencyById.get(p.item_id);
    return { ...p, name: c?.display_name ?? p.item_id, icon: c?.icon ?? null };
  }),
});

const currencyIds = new Set<string>();
const itemIds = new Set<string>();

for (const type of [undefined, ...CONFIG.currencyExchangeTypes]) {
  const lines = getCurrencySnapshot(db, { type, fetchedAt }).map(enrichCurrency);
  lines.forEach((l) => currencyIds.add(l.item_id));
  write(`currency/${type ?? "all"}.json`, { fetchedAt, type: type ?? "all", lines });
}

// The SQL helper caps `limit` at 500, so fetch per type and build "all" by merging.
const allItems: any[] = [];
for (const type of CONFIG.stashItemTypes) {
  const lines = getItemSnapshot(db, { type, fetchedAt, limit: 500 }).map(enrichItem);
  lines.forEach((l) => itemIds.add(l.item_id));
  allItems.push(...lines);
  write(`items/${type}.json`, { fetchedAt, type, lines });
}
allItems.sort((a, b) => b.primary_value - a.primary_value);
write("items/all.json", { fetchedAt, type: "all", lines: allItems });

for (const id of currencyIds) {
  write(`history/currency/${historyKey(id)}.json`, {
    itemId: id,
    points: getCurrencyHistory(db, id, league),
  });
}
for (const id of itemIds) {
  write(`history/items/${historyKey(id)}.json`, {
    itemId: id,
    points: getItemHistory(db, id, league),
  });
}

console.log(
  `Exported snapshot ${new Date(fetchedAt).toISOString()} (${league}): ` +
    `${currencyIds.size} currencies, ${itemIds.size} items -> ${outDir}`,
);
db.close();
