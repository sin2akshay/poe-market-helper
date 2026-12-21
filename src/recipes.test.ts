import { test } from "node:test";
import assert from "node:assert/strict";
import { computeRecipeFlips, EMOTION_LADDER } from "./recipes.ts";

const line = (id: string, price: number, vol = 100) => ({
  item_id: id, display_name: id, icon: null, primary_value: price, volume_primary_value: vol,
  max_volume_currency: "divine", max_volume_rate: 1 / price,
});

test("3-to-1 upgrade profit is output minus three inputs", () => {
  const lines = [line(EMOTION_LADDER[8], 2.49), line(EMOTION_LADDER[9], 8.39)];
  // one step: 3 x 2.49 = 7.47 -> 8.39
  const flips = computeRecipeFlips(lines, { minProfitPct: 0 });
  assert.equal(flips.length, 1);
  assert.equal(flips[0].inputCount, 3);
  assert.ok(Math.abs(flips[0].cost - 7.47) < 1e-9);
  assert.ok(Math.abs(flips[0].profit - 0.92) < 1e-9);
  assert.equal(flips[0].profitPct, 12.3);
});

test("chained upgrades need 3^steps inputs, and dead or unprofitable markets are hidden", () => {
  const lines = [line(EMOTION_LADDER[0], 1), line(EMOTION_LADDER[2], 20), line(EMOTION_LADDER[3], 50, 0.2)];
  const flips = computeRecipeFlips(lines, { minProfitPct: 0 });
  assert.equal(flips.length, 1);
  assert.equal(flips[0].steps, 2);
  assert.equal(flips[0].inputCount, 9);
  assert.equal(flips[0].profit, 11);
});

test("chains above the input cap are skipped", () => {
  const lines = [line(EMOTION_LADDER[0], 0.01), line(EMOTION_LADDER[5], 100)];
  assert.equal(computeRecipeFlips(lines, { minProfitPct: 0 }).length, 0); // 3^5 = 243 inputs
  assert.equal(computeRecipeFlips(lines, { minProfitPct: 0, maxInputs: 243 }).length, 1);
});

test("chain lists every round with counts", () => {
  const lines = [line(EMOTION_LADDER[6], 0.259), line(EMOTION_LADDER[9], 8.39)];
  const [r] = computeRecipeFlips(lines, { minProfitPct: 0 });
  assert.deepEqual(r.chain.map((c) => c.count), [27, 9, 3, 1]);
  assert.equal(r.chain[1].name, EMOTION_LADDER[7]); // not in the lines -> falls back to its id
});

test("prices are also given in the currency each item mostly trades in", () => {
  const a = { ...line(EMOTION_LADDER[8], 2.49), max_volume_currency: "chaos", max_volume_rate: 0.1 };
  const [r] = computeRecipeFlips([a, line(EMOTION_LADDER[9], 8.39)], { minProfitPct: 0 });
  assert.equal(r.buyCurrency, "chaos");
  assert.equal(r.buyUnitPriceIn, 10);
  assert.equal(r.sellCurrency, "divine");
  assert.ok(Math.abs(r.sellPriceIn! - 8.39) < 1e-9);
});
