// Deterministic Forgemaster's Bench (reforging bench) recipes, priced from the
// latest snapshot. Only recipes whose result is NOT random are included, so the
// profit is a real number, not an expected value.
//
// Verified 2026-12-21 against ConquestCapped's 1.0 Liquid Emotions guide and
// Maxroll's reforging guide: three of the same Liquid Emotion upgrade to one of
// the next tier. The "Potent" and "Ancient" variants sit outside this line and
// cannot be upgraded. The bench itself costs no gold.

/** Lowest to highest tier. Ids are the poe.ninja currency ids. */
export const EMOTION_LADDER = [
  "diluted-liquid-ire",
  "diluted-liquid-guilt",
  "diluted-liquid-greed",
  "liquid-paranoia",
  "liquid-envy",
  "liquid-disgust",
  "liquid-despair",
  "concentrated-liquid-fear",
  "concentrated-liquid-suffering",
  "concentrated-liquid-isolation",
];

export const RECIPE_RATIO = 3;

export interface RecipeLineInput {
  item_id: string;
  display_name: string;
  icon: string | null;
  primary_value: number;
  volume_primary_value: number | null;
  /** The currency this item trades most in, and how many of the item one unit of that currency buys. */
  max_volume_currency: string | null;
  max_volume_rate: number | null;
}

export interface RecipeFlip {
  fromId: string;
  fromName: string;
  fromIcon: string | null;
  toId: string;
  toName: string;
  toIcon: string | null;
  /** Number of bench upgrades chained (1 = 3 -> 1, 2 = 9 -> 3 -> 1, ...). */
  steps: number;
  /** Each round of the chain: how many of which tier you hold, from the purchase to the final item. */
  chain: Array<{ name: string; count: number }>;
  /** How many of the starting item you need to buy. */
  inputCount: number;
  /** Prices in divine. */
  /** Currency id (divine, chaos, exalted, ...) the buy side trades most in, and the unit price in it. */
  buyCurrency: string | null;
  buyUnitPriceIn: number | null;
  sellCurrency: string | null;
  sellPriceIn: number | null;
  unitPrice: number;
  outputPrice: number;
  cost: number;
  profit: number;
  profitPct: number;
  /** Traded volume (divine) of the thinner side. Low means hard to buy or sell. */
  minVolume: number;
  lowVolume: boolean;
}

export interface RecipeOptions {
  minProfitPct?: number;
  /** Minimum absolute profit in divine, so tiny margins on cheap items are hidden. */
  minProfit?: number;
  /** Hide recipes where either side traded less than this (divine). */
  hideBelowVolume?: number;
  lowVolumeBelow?: number;
  /** Skip chains needing more inputs than this: too much manual bench work, and buying that many moves the price. */
  maxInputs?: number;
  maxResults?: number;
}

/** Price of one unit in the currency it mostly trades in (poe.ninja's rate is units of the item per 1 of that currency). */
function priceIn(l: RecipeLineInput): number | null {
  return l.max_volume_currency && l.max_volume_rate && l.max_volume_rate > 0 ? 1 / l.max_volume_rate : null;
}

export function computeRecipeFlips(lines: RecipeLineInput[], opts: RecipeOptions = {}): RecipeFlip[] {
  const minProfitPct = opts.minProfitPct ?? 10;
  const minProfit = opts.minProfit ?? 0;
  const hideBelow = opts.hideBelowVolume ?? 1;
  const lowBelow = opts.lowVolumeBelow ?? 20;
  const maxInputs = opts.maxInputs ?? 27;
  const byId = new Map(lines.map((l) => [l.item_id, l]));
  const out: RecipeFlip[] = [];

  for (let i = 0; i < EMOTION_LADDER.length - 1; i++) {
    const from = byId.get(EMOTION_LADDER[i]);
    if (!from || !(from.primary_value > 0)) continue;
    for (let j = i + 1; j < EMOTION_LADDER.length; j++) {
      const to = byId.get(EMOTION_LADDER[j]);
      if (!to || !(to.primary_value > 0)) continue;
      const steps = j - i;
      const inputCount = RECIPE_RATIO ** steps;
      if (inputCount > maxInputs) break;
      const cost = inputCount * from.primary_value;
      const profit = to.primary_value - cost;
      const profitPct = (profit / cost) * 100;
      const minVolume = Math.min(from.volume_primary_value ?? 0, to.volume_primary_value ?? 0);
      if (profitPct < minProfitPct || profit < minProfit || minVolume < hideBelow) continue;
      out.push({
        fromId: from.item_id,
        fromName: from.display_name,
        fromIcon: from.icon,
        toId: to.item_id,
        toName: to.display_name,
        toIcon: to.icon,
        steps,
        chain: Array.from({ length: steps + 1 }, (_, k) => ({
          name: byId.get(EMOTION_LADDER[i + k])?.display_name ?? EMOTION_LADDER[i + k],
          count: RECIPE_RATIO ** (steps - k),
        })),
        inputCount,
        buyCurrency: from.max_volume_currency,
        buyUnitPriceIn: priceIn(from),
        sellCurrency: to.max_volume_currency,
        sellPriceIn: priceIn(to),
        unitPrice: from.primary_value,
        outputPrice: to.primary_value,
        cost,
        profit,
        profitPct: Math.round(profitPct * 10) / 10,
        minVolume,
        lowVolume: minVolume < lowBelow,
      });
    }
  }
  return out.sort((a, b) => b.profitPct - a.profitPct).slice(0, opts.maxResults ?? 6);
}
