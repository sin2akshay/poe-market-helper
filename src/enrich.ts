// Shared row enrichment used by both the live API server (src/server.ts) and
// the static-site exporter (src/export-static.ts): parses sparklines, swaps
// icon URLs for locally cached copies, and tidies category names.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

interface AssetManifest {
  currency: Record<string, string>;
  urls: Record<string, string>;
  names?: Record<string, string>;
}

/** Strips GGG tag markup: "Ezomyte [Wand]" -> "Ezomyte Wand", "[Sword|One Hand Sword]" -> "One Hand Sword". */
export function cleanCategory(category: string | null): string | null {
  if (!category) return category;
  return category
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2")
    .replace(/\[([^\]]+)\]/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseSparkline(json: string | null): number[] {
  if (!json) return [];
  try {
    return JSON.parse(json);
  } catch {
    return [];
  }
}

/**
 * @param assetsDir directory holding the icons and manifest.json
 * @param iconPrefix URL prefix put in front of an icon filename
 *   ("/assets/" for the server, "assets/" for the relative static site)
 */
export function createEnricher(assetsDir: string, iconPrefix: string) {
  const manifestPath = join(assetsDir, "manifest.json");
  let manifest: AssetManifest = { currency: {}, urls: {} };
  let manifestMtime = 0;

  // Reloaded when its mtime changes so a re-fetch doesn't need a restart.
  function getManifest(): AssetManifest {
    try {
      const mtime = statSync(manifestPath).mtimeMs;
      if (mtime !== manifestMtime) {
        manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        manifestMtime = mtime;
      }
    } catch {
      /* no manifest yet — icons simply stay null */
    }
    return manifest;
  }

  function localItemIcon(iconUrl: string | null): string | null {
    if (!iconUrl) return null;
    const filename = getManifest().urls[iconUrl];
    return filename ? `${iconPrefix}${filename}` : null;
  }

  function localCurrencyIcon(slug: string): string | null {
    const filename = getManifest().currency[slug];
    return filename ? `${iconPrefix}${filename}` : null;
  }

  /** Proper name from GGG metadata, falling back to title-cased slug. */
  function currencyDisplayName(slug: string): string {
    const known = getManifest().names?.[slug];
    if (known) return known;
    return slug
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  const enrichCurrency = (l: any) => ({
    ...l,
    sparkline: parseSparkline(l.sparkline_json),
    icon: localCurrencyIcon(l.item_id),
    display_name: currencyDisplayName(l.item_id),
  });

  const enrichItem = (l: any) => ({
    ...l,
    sparkline: parseSparkline(l.sparkline_json),
    corrupted: l.corrupted !== undefined ? Boolean(l.corrupted) : undefined,
    icon: localItemIcon(l.icon),
    category: cleanCategory(l.category),
    base_type: l.base_type !== undefined ? cleanCategory(l.base_type) : undefined,
  });

  return { enrichCurrency, enrichItem };
}
