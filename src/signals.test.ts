import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSignals } from "./signals.ts";

const H = 3600_000;

test("price above a stable median with rising volume", () => {
  const pts = Array.from({ length: 72 }, (_, i) => ({ t: i * H, price: i < 60 ? 1 : 1.3, depth: 100 }));
  const s = computeSignals(pts, "currency", { price: 1.3, depth: 200, change: 5 });
  assert.equal(s.vsMedian, 30);
  assert.equal(s.volumeRatio, 2);
  assert.equal(s.tier, "deep");
  assert.equal(s.held, 1);
  assert.ok(s.score > 0);
});

test("no history falls back to poe.ninja change and flags thin items", () => {
  const s = computeSignals(undefined, "item", { price: 1, depth: 3, change: -8 });
  assert.equal(s.vsMedian, null);
  assert.equal(s.tier, "thin");
  assert.ok(s.score >= 0);
});
