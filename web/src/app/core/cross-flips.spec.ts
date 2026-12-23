import { CrossFlip, computeCrossFlips, rankCrossFlips, flipSteps, PairItem } from './cross-flips';

const rates = { chaosPerDivine: 25, exaltedPerDivine: 300 };

// Greater Jeweller's Orb numbers from poe.ninja (2026-12-21).
const gjo: PairItem = {
  item_id: 'greater-jewellers-orb',
  name: "Greater Jeweller's Orb",
  icon: null,
  overview_type: 'Currency',
  pairs: [
    { id: 'divine', rate: 0.0144, volume: 17 },
    { id: 'chaos', rate: 0.17, volume: 46 }
  ]
};

describe('cross-currency flips', () => {
  it('buys on the cheap market and sells on the dear one', () => {
    const [f] = computeCrossFlips([gjo], rates, { minPnlPct: 25, minVolume: 0 });
    expect(f.buy).toBe('chaos');
    expect(f.sell).toBe('divine');
    // 0.17 chaos = 0.0068 div; selling at 0.0144 div is +111.8%
    expect(f.pnlPct).toBeCloseTo(111.76, 1);
    expect(f.minVolume).toBe(17);
  });

  it('only lists the cheaper side as the buy currency', () => {
    const flips = computeCrossFlips([gjo], rates, { minPnlPct: 0, minVolume: 0 });
    expect(flips.length).toBe(1);
  });

  it('applies the profit and volume filters', () => {
    expect(computeCrossFlips([gjo], rates, { minPnlPct: 200, minVolume: 0 })).toEqual([]);
    expect(computeCrossFlips([gjo], rates, { minPnlPct: 0, minVolume: 18 })).toEqual([]);
  });

  it('ignores pairs against non-base currencies and dead pairs', () => {
    const item: PairItem = { ...gjo, pairs: [{ id: 'annul', rate: 1, volume: 50 }, { id: 'chaos', rate: 0.17, volume: 0 }, gjo.pairs[0]] };
    expect(computeCrossFlips([item], rates, { minPnlPct: 0, minVolume: 0 })).toEqual([]);
  });

  it('builds a worked example sized at one divine', () => {
    const [f] = computeCrossFlips([gjo], rates, { minPnlPct: 25, minVolume: 0 });
    const s = flipSteps(f, rates)!;
    expect(s.pay).toBeCloseTo(25, 5); // 1 div = 25 chaos
    expect(s.items).toBeCloseTo(25 / 0.17, 5);
    expect(s.receive).toBeCloseTo((25 / 0.17) * 0.0144, 5); // ~2.12 div
    expect(s.receiveInBuy).toBeCloseTo(s.receive * 25, 5);
  });
});

describe('rankCrossFlips', () => {
  const flip = (pnlPct: number) => ({ pnlPct }) as CrossFlip;

  it('puts gaps over 50% after the believable ones', () => {
    const ranked = rankCrossFlips([flip(700), flip(49), flip(20), flip(51)]);
    expect(ranked.map((f) => f.pnlPct)).toEqual([49, 20, 700, 51]);
  });
});
