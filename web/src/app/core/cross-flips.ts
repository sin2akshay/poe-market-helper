// Cross-currency flips: the same item is priced separately in each currency it
// trades against (divine, chaos, exalted). Buy where it is cheap, sell where it
// is dear, and the gap is the profit. poe.ninja gives these per-pair prices in
// its exchange "details" data; see src/ingest.ts.

export type BaseCurrency = 'divine' | 'chaos' | 'exalted';

export interface PairPrice {
  id: string;
  /** The item's price in this currency. */
  rate: number;
  /** Volume (divine) poe.ninja reports for this pair. */
  volume: number | null;
}

export interface PairItem {
  item_id: string;
  name: string;
  icon: string | null;
  overview_type: string;
  pairs: PairPrice[];
}

export interface PairsResponse {
  fetchedAt: number;
  rates: { exaltedPerDivine: number | null; chaosPerDivine: number | null };
  items: PairItem[];
}

export interface CrossFlip {
  item: PairItem;
  buy: BaseCurrency;
  sell: BaseCurrency;
  /** Item price in the buy and sell currency. */
  buyPrice: number;
  sellPrice: number;
  /** Profit per cycle, percent. */
  pnlPct: number;
  /** Volume (divine) of the thinner of the two markets. */
  minVolume: number;
}

/** A gap this big is more often a stale or one-sided rate than real profit. */
export const SUSPECT_PNL_PCT = 50;

/** Believable gaps first (biggest first), then the ones to check by hand. */
export function rankCrossFlips(flips: CrossFlip[], keep = 40, keepSuspect = 10): CrossFlip[] {
  const sane = flips.filter((f) => f.pnlPct <= SUSPECT_PNL_PCT).slice(0, keep);
  const suspect = flips.filter((f) => f.pnlPct > SUSPECT_PNL_PCT).slice(0, keepSuspect);
  return [...sane, ...suspect];
}

export interface FlipSteps {
  pay: number;
  buy: BaseCurrency;
  items: number;
  receive: number;
  sell: BaseCurrency;
  /** What you receive, valued in the buy currency. */
  receiveInBuy: number;
}

const BASE: BaseCurrency[] = ['divine', 'chaos', 'exalted'];

function isBase(id: string): id is BaseCurrency {
  return (BASE as string[]).includes(id);
}

/** How many divine one unit of the currency is worth. */
export function divinePerUnit(
  cur: BaseCurrency,
  rates: { exaltedPerDivine: number | null; chaosPerDivine: number | null }
): number | null {
  if (cur === 'divine') return 1;
  const perDiv = cur === 'chaos' ? rates.chaosPerDivine : rates.exaltedPerDivine;
  return perDiv && perDiv > 0 ? 1 / perDiv : null;
}

export function computeCrossFlips(
  items: PairItem[],
  rates: PairsResponse['rates'],
  opts: { minPnlPct: number; minVolume: number }
): CrossFlip[] {
  const out: CrossFlip[] = [];
  for (const item of items) {
    const priced = item.pairs
      .filter((p) => isBase(p.id) && p.rate > 0 && (p.volume ?? 0) > 0)
      .map((p) => ({ cur: p.id as BaseCurrency, p, div: p.rate * (divinePerUnit(p.id as BaseCurrency, rates) ?? NaN) }))
      .filter((x) => Number.isFinite(x.div));
    // One row per buy currency, paired with the best currency to sell for.
    for (const buy of priced) {
      let best: (typeof priced)[number] | null = null;
      for (const sell of priced) {
        if (sell.cur === buy.cur || sell.div <= buy.div) continue;
        if (!best || sell.div > best.div) best = sell;
      }
      if (!best) continue;
      const pnlPct = (best.div / buy.div - 1) * 100;
      const minVolume = Math.min(buy.p.volume ?? 0, best.p.volume ?? 0);
      if (pnlPct < opts.minPnlPct || minVolume < opts.minVolume) continue;
      out.push({ item, buy: buy.cur, sell: best.cur, buyPrice: buy.p.rate, sellPrice: best.p.rate, pnlPct, minVolume });
    }
  }
  return out.sort((a, b) => b.pnlPct - a.pnlPct);
}

/** Worked example for a flip, sized at roughly `budgetDiv` divine. */
export function flipSteps(
  f: CrossFlip,
  rates: PairsResponse['rates'],
  budgetDiv = 1
): FlipSteps | null {
  const buyDiv = divinePerUnit(f.buy, rates);
  const sellDiv = divinePerUnit(f.sell, rates);
  if (!buyDiv || !sellDiv) return null;
  const pay = budgetDiv / buyDiv;
  const items = pay / f.buyPrice;
  const receive = items * f.sellPrice;
  return { pay, buy: f.buy, items, receive, sell: f.sell, receiveInBuy: (receive * sellDiv) / buyDiv };
}
