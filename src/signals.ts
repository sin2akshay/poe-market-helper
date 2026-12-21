// History-based trading signals layered on top of the poe.ninja snapshots.
// poe.ninja's own "% change" is a 7-period cumulative number, so it says what
// already happened. These signals add context from our stored hourly history:
// how far the price sits from its recent median, whether that has held, how
// deep the market is, and a single liquidity-adjusted score for ranking flips.
import type { DatabaseSync } from "node:sqlite";

export type DepthTier = "thin" | "medium" | "deep";

export interface Signals {
  /** % the current price is above (+) / below (-) its median over the stored history. */
  vsMedian: number | null;
  /** Same, over the last 3 days. */
  vsMedian3d: number | null;
  /** Share (0-1) of the last 24 snapshots whose price was on the same side of the median as now. */
  held: number | null;
  /** Hours of history behind these numbers. */
  historyHours: number;
  /** Current volume (currency) divided by its average over the stored history. */
  volumeRatio: number | null;
  tier: DepthTier;
  /** Liquidity-adjusted flip score, higher is better. 0 when there is no usable edge. */
  score: number;
}

export interface HistPoint {
  t: number;
  price: number;
  /** Currency: trade volume in divine. Item: listing count. */
  depth: number | null;
}

export type SignalIndex = Map<string, HistPoint[]>;

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Currency volume (divine) -> tier. Items use listing count instead. */
export function currencyTier(volume: number | null): DepthTier {
  if (volume === null || volume < 5) return "thin";
  return volume < 100 ? "medium" : "deep";
}
export function itemTier(listings: number | null): DepthTier {
  if (listings === null || listings < 10) return "thin";
  return listings < 30 ? "medium" : "deep";
}

export function computeSignals(
  points: HistPoint[] | undefined,
  kind: "currency" | "item",
  current: { price: number; depth: number | null; change: number | null },
): Signals {
  const tier = kind === "currency" ? currencyTier(current.depth) : itemTier(current.depth);
  const pts = points ?? [];
  const now = pts.length ? pts[pts.length - 1].t : 0;
  const historyHours = pts.length > 1 ? Math.round((now - pts[0].t) / HOUR) : 0;

  // Needs about a day of history before a median means anything.
  const enough = historyHours >= 24;
  const med = enough ? median(pts.map((p) => p.price)) : null;
  const med3 = enough ? median(pts.filter((p) => p.t >= now - 3 * DAY).map((p) => p.price)) : null;
  const pct = (m: number | null) => (m && m > 0 ? ((current.price - m) / m) * 100 : null);
  const vsMedian = pct(med);
  const vsMedian3d = pct(med3);

  let held: number | null = null;
  if (med !== null && pts.length >= 6) {
    const recent = pts.slice(-24);
    const above = current.price >= med;
    held = recent.filter((p) => (p.price >= med) === above).length / recent.length;
  }

  let volumeRatio: number | null = null;
  if (kind === "currency" && current.depth !== null) {
    const vols = pts.map((p) => p.depth).filter((v): v is number => v !== null && v > 0);
    const avg = vols.length ? vols.reduce((a, b) => a + b, 0) / vols.length : 0;
    if (avg > 0 && historyHours >= 24) volumeRatio = Math.round((current.depth / avg) * 100) / 100;
  }

  // Edge: distance from the median when we have one, else poe.ninja's change.
  const edge = Math.abs(vsMedian ?? current.change ?? 0);
  const liquidity =
    kind === "currency"
      ? Math.min(1, Math.log10(1 + (current.depth ?? 0)) / 3)
      : Math.min(1, (current.depth ?? 0) / 50);
  const confidence = held === null ? 0.5 : 0.5 + 0.5 * held;
  const score = Math.round(edge * liquidity * confidence * 10) / 10;

  return {
    vsMedian: vsMedian === null ? null : Math.round(vsMedian * 10) / 10,
    vsMedian3d: vsMedian3d === null ? null : Math.round(vsMedian3d * 10) / 10,
    held: held === null ? null : Math.round(held * 100) / 100,
    historyHours,
    volumeRatio,
    tier,
    score,
  };
}

let cache: { key: string; currency: SignalIndex; items: SignalIndex } | null = null;

/** All history for the league, grouped by item id. Cached per snapshot. */
export function getSignalIndex(db: DatabaseSync, fetchedAt: number, league?: string) {
  const key = `${fetchedAt}|${league ?? ""}`;
  if (cache?.key === key) return cache;
  const load = (table: string, depthCol: string): SignalIndex => {
    const rows = db
      .prepare(
        `SELECT item_id, fetched_at, primary_value, ${depthCol} AS depth FROM ${table}
         WHERE (? IS NULL OR league = ?) ORDER BY fetched_at ASC`,
      )
      .all(league ?? null, league ?? null) as Array<{
      item_id: string;
      fetched_at: number;
      primary_value: number;
      depth: number | null;
    }>;
    const index: SignalIndex = new Map();
    for (const r of rows) {
      let list = index.get(r.item_id);
      if (!list) index.set(r.item_id, (list = []));
      list.push({ t: r.fetched_at, price: r.primary_value, depth: r.depth });
    }
    return index;
  };
  cache = {
    key,
    currency: load("currency_snapshots", "volume_primary_value"),
    items: load("item_snapshots", "listing_count"),
  };
  return cache;
}

export function withSignals<T extends Record<string, any>>(
  line: T,
  kind: "currency" | "item",
  index: SignalIndex,
): T & { signals: Signals } {
  const depth = kind === "currency" ? line.volume_primary_value ?? null : line.listing_count ?? null;
  return {
    ...line,
    signals: computeSignals(index.get(line.item_id), kind, {
      price: line.primary_value,
      depth,
      change: line.spark_total_change ?? null,
    }),
  };
}
