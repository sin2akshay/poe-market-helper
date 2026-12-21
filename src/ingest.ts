import { CONFIG } from "./config.ts";
import { openDb, insertCurrencySnapshots, insertItemSnapshots, insertPairSnapshots } from "./db.ts";
import {
  RateLimitedError,
  fetchCurrencyExchangeOverview,
  fetchExchangeDetails,
  fetchStashItemOverview,
  pickDefaultLeague,
} from "./poeninja/client.ts";

/**
 * Per-pair prices: the overview feed only gives one blended rate per item, but
 * the details endpoint lists the item's price in each currency it trades
 * against (divine, chaos, exalted). One request per liquid item, spaced out,
 * busiest first, and we stop at the first 429 rather than push through it.
 */
async function ingestPairs(
  db: ReturnType<typeof openDb>,
  league: string,
  fetchedAt: number,
  targets: Array<{ type: string; id: string; detailsId: string; volume: number }>,
) {
  const todo = targets.sort((a, b) => b.volume - a.volume).slice(0, CONFIG.pairMaxItems);
  let stored = 0;
  for (const t of todo) {
    try {
      const d = await fetchExchangeDetails(league, t.type, t.detailsId);
      insertPairSnapshots(
        db,
        d.pairs
          .filter((p) => p.rate > 0)
          .map((p) => ({
            fetchedAt,
            league,
            overviewType: t.type,
            itemId: t.id,
            pairId: p.id,
            rate: p.rate,
            volume: p.volumePrimaryValue ?? null,
          })),
      );
      stored++;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        console.error("  pairs: rate limited, stopping early");
        break;
      }
      console.error(`  pairs/${t.id} failed:`, (err as Error).message);
    }
    await new Promise((r) => setTimeout(r, CONFIG.pairDelayMs));
  }
  console.log(`  pairs: ${stored}/${todo.length} liquid currencies`);
}

async function main() {
  const league = CONFIG.league ?? (await pickDefaultLeague());
  const fetchedAt = Date.now();
  console.log(`Ingesting poe.ninja PoE2 economy snapshot for league "${league}"`);

  const db = openDb();
  // Liquid currencies to fetch per-pair prices for after the overviews.
  const pairTargets: Array<{ type: string; id: string; detailsId: string; volume: number }> = [];

  for (const type of CONFIG.currencyExchangeTypes) {
    try {
      const overview = await fetchCurrencyExchangeOverview(league, type);
      insertCurrencySnapshots(
        db,
        overview.lines.map((line) => ({
          fetchedAt,
          league,
          overviewType: type,
          itemId: line.id,
          primaryValue: line.primaryValue,
          volumePrimaryValue: line.volumePrimaryValue ?? null,
          maxVolumeCurrency: line.maxVolumeCurrency ?? null,
          maxVolumeRate: line.maxVolumeRate ?? null,
          sparkTotalChange: line.sparkline?.totalChange ?? null,
          sparklineJson: line.sparkline ? JSON.stringify(line.sparkline.data) : null,
        })),
      );
      const detailsIds = new Map(overview.core.items.map((i) => [i.id, i.detailsId]));
      for (const line of overview.lines) {
        if (!CONFIG.baseCurrencies.includes(line.id) && (line.volumePrimaryValue ?? 0) >= CONFIG.pairMinVolume) {
          pairTargets.push({ type, id: line.id, detailsId: detailsIds.get(line.id) ?? line.id, volume: line.volumePrimaryValue });
        }
      }
      console.log(`  currency/${type}: ${overview.lines.length} rows`);
    } catch (err) {
      console.error(`  currency/${type} failed:`, (err as Error).message);
    }
  }

  for (const type of CONFIG.stashItemTypes) {
    try {
      const overview = await fetchStashItemOverview(league, type);
      insertItemSnapshots(
        db,
        overview.lines.map((line) => ({
          fetchedAt,
          league,
          overviewType: type,
          itemId: line.itemId,
          detailsId: line.detailsId ?? null,
          name: line.name,
          baseType: line.baseType ?? null,
          category: line.category ?? null,
          levelRequired: line.levelRequired ?? null,
          primaryValue: line.primaryValue,
          listingCount: line.listingCount ?? null,
          corrupted: Boolean(line.corrupted),
          sparkTotalChange: line.sparkLine?.totalChange ?? null,
          sparklineJson: line.sparkLine ? JSON.stringify(line.sparkLine.data) : null,
          icon: line.icon ?? null,
        })),
      );
      console.log(`  item/${type}: ${overview.lines.length} rows`);
    } catch (err) {
      console.error(`  item/${type} failed:`, (err as Error).message);
    }
  }

  await ingestPairs(db, league, fetchedAt, pairTargets);

  db.close();
  console.log("Done.");
}

main().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exitCode = 1;
});
