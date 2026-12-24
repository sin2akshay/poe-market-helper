/**
 * Which game this instance tracks. poe.ninja serves each game under its own
 * path (/poe2/..., and for Path of Exile 1 a different one), so adding a game
 * starts here. Only poe2 is implemented today.
 */
export const GAME = { id: "poe2", name: "Path of Exile 2", ninjaPath: "poe2" } as const;

export const CONFIG = {
  // poe.ninja asks for a descriptive User-Agent identifying the app + a contact.
  userAgent: "PoE2EconomyTracker/0.1.0 (+https://github.com/sin2akshay/poe-market-helper)",

  dbPath: new URL("../data/poe2-economy.sqlite", import.meta.url),

  // Set to a specific league name to pin ingestion to it (e.g. "Standard").
  // Leave null to auto-pick the current non-hardcore challenge league.
  league: null as string | null,

  // Per-pair prices (cross-currency flips): only currencies trading at least this
  // much (divine) are fetched, one request each, spaced out to stay polite.
  baseCurrencies: ["divine", "chaos", "exalted"],
  pairMinVolume: 10,
  pairMaxItems: 300,
  pairDelayMs: 250,

  // https://poe.ninja/docs/api - accepted `type` values per overview kind.
  currencyExchangeTypes: [
    "Currency",
    "Fragments",
    "Abyss",
    "UncutGems",
    "LineageSupportGems",
    "Essences",
    "SoulCores",
    "Idols",
    "Runes",
    "Ritual",
    "Expedition",
    "Delirium",
    "Breach",
    "Verisium",
    "Forgemarks",
  ],

  stashItemTypes: [
    "UniqueWeapons",
    "UniqueArmours",
    "UniqueAccessories",
    "UniqueFlasks",
    "UniqueCharms",
    "UniqueJewels",
    "UniqueSanctumRelics",
    "UniqueTablets",
    "PrecursorTablets",
  ],
};
