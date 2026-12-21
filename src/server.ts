import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, GAME } from "./config.ts";
import { createEnricher } from "./enrich.ts";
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
  getFlipCandidates,
  getRates,
  getInsights,
  getPairs,
} from "./db.ts";

const PORT = Number(process.env.PORT ?? 4300);
const WEB_DIST = fileURLToPath(new URL("../web/dist/web", import.meta.url));
const ASSETS_DIR = fileURLToPath(new URL("../data/assets", import.meta.url));

const db = openDb();

const enrichers = createEnricher(ASSETS_DIR, "/assets/");
const { enrichCurrency, enrichItem } = enrichers;

/** Enrichers that also attach history-based signals for the given snapshot. */
function signalEnrichers(fetchedAt: number) {
  const idx = getSignalIndex(db, fetchedAt);
  return {
    currency: (l: any) => withSignals(enrichCurrency(l), "currency", idx.currency),
    item: (l: any) => withSignals(enrichItem(l), "item", idx.items),
  };
}

function json(res: import("node:http").ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(payload);
}

const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
};

async function serveStatic(res: import("node:http").ServerResponse, pathname: string) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  let filePath = join(WEB_DIST, safePath);
  if (!existsSync(filePath) || !filePath.startsWith(WEB_DIST)) {
    filePath = join(WEB_DIST, "index.html"); // Angular SPA fallback
  }
  if (!existsSync(filePath)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not built yet - run `npm run build:web` first, or use `npm run dev` for development.");
    return;
  }
  const body = await readFile(filePath);
  res.writeHead(200, { "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream" });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    const filename = url.pathname.slice("/assets/".length);
    const filePath = join(ASSETS_DIR, filename);
    if (!/^[a-f0-9]+\.(png|jpg|jpeg|webp|gif)$/i.test(filename) || !existsSync(filePath)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const body = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[extname(filePath)] ?? "image/png",
      "Cache-Control": "public, max-age=604800, immutable",
    });
    res.end(body);
    return;
  }

  if (!url.pathname.startsWith("/api/")) {
    return serveStatic(res, url.pathname);
  }

  try {
    const fetchedAtParam = url.searchParams.get("fetchedAt");
    const fetchedAt = fetchedAtParam ? Number(fetchedAtParam) : getLatestFetchedAt(db);

    if (url.pathname === "/api/meta") {
      return json(res, 200, {
        game: { id: GAME.id, name: GAME.name },
        league: CONFIG.league,
        currencyExchangeTypes: CONFIG.currencyExchangeTypes,
        stashItemTypes: CONFIG.stashItemTypes,
      });
    }

    if (url.pathname === "/api/summary") {
      const summary = getSummary(db);
      if (!summary) return json(res, 404, { error: "No data yet - run `npm run ingest`." });
      const rates = getRates(db, summary.fetchedAt);
      return json(res, 200, { ...summary, ...rates, game: { id: GAME.id, name: GAME.name } });
    }

    if (url.pathname === "/api/insights") {
      if (fetchedAt === null) return json(res, 404, { error: "No data yet" });
      const insights = getInsights(db, fetchedAt);
      return json(res, 200, {
        ...insights,
        gainers: insights.gainers.map(enrichCurrency),
        losers: insights.losers.map(enrichCurrency),
        volumeLeaders: insights.volumeLeaders.map(enrichCurrency),
        mostVolatile: insights.mostVolatile.map(enrichCurrency),
        itemGainers: (insights.itemGainers as any[]).map(enrichItem),
        itemLosers: (insights.itemLosers as any[]).map(enrichItem),
      });
    }

    if (url.pathname === "/api/currency") {
      if (fetchedAt === null) return json(res, 404, { error: "No data yet" });
      const type = url.searchParams.get("type") ?? undefined;
      const lines = getCurrencySnapshot(db, { type, fetchedAt }).map(signalEnrichers(fetchedAt).currency);
      return json(res, 200, { fetchedAt, type: type ?? "all", lines });
    }

    if (url.pathname === "/api/currency/history") {
      const id = url.searchParams.get("id");
      if (!id) return json(res, 400, { error: "id query param required" });
      return json(res, 200, { itemId: id, points: getCurrencyHistory(db, id) });
    }

    if (url.pathname === "/api/items") {
      if (fetchedAt === null) return json(res, 404, { error: "No data yet" });
      const type = url.searchParams.get("type") ?? undefined;
      const sort = url.searchParams.get("sort") ?? undefined;
      const dir = (url.searchParams.get("dir") as "asc" | "desc") ?? undefined;
      const limit = url.searchParams.get("limit")
        ? Number(url.searchParams.get("limit"))
        : undefined;
      const maxListings = url.searchParams.get("maxListings")
        ? Number(url.searchParams.get("maxListings"))
        : undefined;
      const lines = getItemSnapshot(db, { type, fetchedAt, sort, dir, limit, maxListings }).map(
        signalEnrichers(fetchedAt).item,
      );
      return json(res, 200, { fetchedAt, type: type ?? "all", lines });
    }

    if (url.pathname === "/api/items/history") {
      const id = url.searchParams.get("id");
      if (!id) return json(res, 400, { error: "id query param required" });
      return json(res, 200, { itemId: id, points: getItemHistory(db, id) });
    }

    if (url.pathname === "/api/pairs") {
      if (fetchedAt === null) return json(res, 404, { error: "No data yet" });
      const currencyById = new Map(
        getCurrencySnapshot(db, { fetchedAt }).map((l) => [l.item_id, enrichCurrency(l)]),
      );
      return json(res, 200, {
        fetchedAt,
        rates: getRates(db, fetchedAt),
        items: getPairs(db, fetchedAt).map((p) => {
          const c: any = currencyById.get(p.item_id);
          return { ...p, name: c?.display_name ?? p.item_id, icon: c?.icon ?? null };
        }),
      });
    }

    if (url.pathname === "/api/recipes") {
      if (fetchedAt === null) return json(res, 404, { error: "No data yet" });
      const exPerDiv = getRates(db, fetchedAt).exaltedPerDivine;
      const lines = getCurrencySnapshot(db, { fetchedAt }).map(enrichCurrency) as any[];
      return json(res, 200, {
        fetchedAt,
        recipes: computeRecipeFlips(lines, { minProfit: exPerDiv ? 5 / exPerDiv : 0 }),
      });
    }

    if (url.pathname === "/api/flips") {
      if (fetchedAt === null) return json(res, 404, { error: "No data yet" });
      const minChange = url.searchParams.get("minChange")
        ? Number(url.searchParams.get("minChange"))
        : undefined;
      const maxListings = url.searchParams.get("maxListings")
        ? Number(url.searchParams.get("maxListings"))
        : undefined;
      const minListings = url.searchParams.get("minListings")
        ? Number(url.searchParams.get("minListings"))
        : undefined;
      const minVolume = url.searchParams.get("minVolume")
        ? Number(url.searchParams.get("minVolume"))
        : undefined;
      const limit = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined;
      const { items, liquidItems, currencies } = getFlipCandidates(db, {
        fetchedAt,
        minChange,
        maxListings,
        minListings,
        minVolume,
        limit,
      });
      const se = signalEnrichers(fetchedAt);
      const byScore = <T extends { signals: { score: number } }>(l: T[]) =>
        l.sort((a, b) => b.signals.score - a.signals.score);
      return json(res, 200, {
        fetchedAt,
        items: byScore((items as any[]).map(se.item)),
        liquidItems: byScore((liquidItems as any[]).map(se.item)),
        currencies: byScore((currencies as any[]).map(se.currency)),
      });
    }

    return json(res, 404, { error: "Unknown endpoint" });
  } catch (err) {
    console.error(err);
    return json(res, 500, { error: (err as Error).message });
  }
});

server.listen(PORT, () => {
  console.log(`PoE2 economy API + dashboard running at http://localhost:${PORT}`);
});
