// Drop-in replacement for ApiService used by the GitHub Pages build (the
// "static" configuration swaps it in via angular.json `fileReplacements`).
// Instead of a REST API it reads the JSON snapshots written by
// `npm run export:static`, and re-implements the server's sort/filter logic
// in the browser.
import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { PairsResponse } from './cross-flips';
import {
  CurrencyResponse,
  FlipCurrencyLine,
  FlipItemLine,
  FlipsResponse,
  HistoryPoint,
  Insights,
  ItemLine,
  ItemResponse,
  Meta,
  RecipesResponse,
  Summary
} from './models';

/** Must stay identical to `historyKey` in src/history-key.ts. */
export function historyKey(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${slug}-${h.toString(16).padStart(8, '0')}`;
}

type HistoryResponse = { itemId: string; points: HistoryPoint[] };

const ITEM_SORT_KEYS: Record<string, keyof ItemLine> = {
  value: 'primary_value',
  change: 'spark_total_change',
  listings: 'listing_count',
  name: 'name'
};

/** SQLite ordering: NULL sorts before every value ascending, after every value descending. */
function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return a < b ? -1 : 1;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  // Relative URLs resolve against <base href>, so the site works under /<repo>/.
  private base = 'data';
  private http = inject(HttpClient);

  getSummary(): Observable<Summary> {
    return this.http.get<Summary>(`${this.base}/summary.json`);
  }

  getMeta(): Observable<Meta> {
    return this.http.get<Meta>(`${this.base}/meta.json`);
  }

  getPairs(): Observable<PairsResponse> {
    return this.http.get<PairsResponse>(`${this.base}/pairs.json`);
  }

  getRecipes(): Observable<RecipesResponse> {
    return this.http.get<RecipesResponse>(`${this.base}/recipes.json`);
  }

  getInsights(): Observable<Insights> {
    return this.http.get<Insights>(`${this.base}/insights.json`);
  }

  getCurrency(type?: string): Observable<CurrencyResponse> {
    return this.http.get<CurrencyResponse>(`${this.base}/currency/${type || 'all'}.json`);
  }

  getCurrencyHistory(id: string): Observable<HistoryResponse> {
    return this.http.get<HistoryResponse>(`${this.base}/history/currency/${historyKey(id)}.json`);
  }

  getItems(opts: {
    type?: string;
    sort?: string;
    dir?: 'asc' | 'desc';
    limit?: number;
    maxListings?: number;
  }): Observable<ItemResponse> {
    return this.http.get<ItemResponse>(`${this.base}/items/${opts.type || 'all'}.json`).pipe(
      map((res) => {
        const key = ITEM_SORT_KEYS[opts.sort ?? 'value'] ?? 'primary_value';
        const sign = opts.dir === 'asc' ? 1 : -1;
        const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
        const max = opts.maxListings;
        const lines = res.lines
          .filter((l) => max === undefined || (l.listing_count !== null && l.listing_count <= max))
          .sort((a, b) => sign * compare(a[key], b[key]))
          .slice(0, limit);
        return { ...res, lines };
      })
    );
  }

  getItemHistory(itemId: string): Observable<HistoryResponse> {
    return this.http.get<HistoryResponse>(`${this.base}/history/items/${historyKey(itemId)}.json`);
  }

  /** Mirrors getFlipCandidates() in src/db.ts. */
  getFlips(opts: {
    minChange?: number;
    maxListings?: number;
    minListings?: number;
    minVolume?: number;
    limit?: number;
  }): Observable<FlipsResponse> {
    const minChange = opts.minChange ?? 20;
    const maxListings = opts.maxListings ?? 60;
    const minListings = opts.minListings ?? 30;
    const minVolume = opts.minVolume ?? 100;
    const limit = Math.min(Math.max(opts.limit ?? 30, 1), 200);

    return new Observable<FlipsResponse>((subscriber) => {
      const sub = this.getCurrency().subscribe({
        error: (e) => subscriber.error(e),
        next: (cur) => {
          this.http.get<ItemResponse>(`${this.base}/items/all.json`).subscribe({
            error: (e) => subscriber.error(e),
            next: (all) => {
              const currencies = cur.lines
                .filter(
                  (l) =>
                    (l.volume_primary_value ?? -Infinity) >= minVolume &&
                    Math.abs(l.spark_total_change ?? 0) >= minChange &&
                    l.spark_total_change !== null &&
                    !['divine', 'exalted', 'chaos'].includes(l.item_id)
                )
                .sort((a, b) => (b.signals?.score ?? 0) - (a.signals?.score ?? 0) || (b.volume_primary_value ?? 0) - (a.volume_primary_value ?? 0))
                .slice(0, limit)
                .map(
                  (l) =>
                    ({
                      ...l,
                      kind: 'currency',
                      name: l.item_id,
                      category: l.overview_type,
                      listing_count: null
                    }) as unknown as FlipCurrencyLine
                );

              const movers = all.lines.filter(
                (l) => l.listing_count !== null && (l.spark_total_change ?? -Infinity) >= minChange
              );
              // Liquidity-adjusted score first (see src/signals.ts), raw % change as tiebreak.
              const byChange = (a: ItemLine, b: ItemLine) =>
                (b.signals?.score ?? 0) - (a.signals?.score ?? 0) ||
                (b.spark_total_change ?? 0) - (a.spark_total_change ?? 0);
              const asFlip = (l: ItemLine) => ({ ...l, kind: 'item' }) as unknown as FlipItemLine;

              const liquidItems = movers
                .filter((l) => l.listing_count! >= minListings && l.primary_value >= 0.05)
                .sort(byChange)
                .slice(0, limit)
                .map(asFlip);
              const items = movers
                .filter((l) => l.listing_count! <= maxListings)
                .sort(byChange)
                .slice(0, limit)
                .map(asFlip);

              subscriber.next({ fetchedAt: all.fetchedAt, items, liquidItems, currencies });
              subscriber.complete();
            }
          });
        }
      });
      return () => sub.unsubscribe();
    });
  }
}
