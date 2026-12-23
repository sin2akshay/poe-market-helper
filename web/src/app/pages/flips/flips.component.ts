import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { DenomService } from '../../core/denom.service';
import { FlipCurrencyLine, FlipItemLine, RecipeFlip } from '../../core/models';
import { TypeNamePipe } from '../../core/type-name.pipe';
import { BaseCurrency, CrossFlip, PairsResponse, SUSPECT_PNL_PCT, computeCrossFlips, flipSteps, rankCrossFlips } from '../../core/cross-flips';
import { SparklineComponent } from '../../shared/sparkline.component';

@Component({
  changeDetection: ChangeDetectionStrategy.Default,
  selector: 'app-flips',
  standalone: true,
  imports: [CommonModule, FormsModule, SparklineComponent, TypeNamePipe],
  templateUrl: './flips.component.html',
  styleUrl: './flips.component.css'
})
export class FlipsComponent implements OnInit {
  loading = true;
  error: string | null = null;
  minChange = 10;
  minVolume = 100;
  minListings = 30;
  maxListings = 60;

  query = '';
  currencies: FlipCurrencyLine[] = [];
  liquidItems: FlipItemLine[] = [];
  snipes: FlipItemLine[] = [];
  recipes: RecipeFlip[] = [];

  pairs: PairsResponse | null = null;
  crossMinPnl = 25;
  crossMinVolume = 100;
  readonly suspectPct = SUSPECT_PNL_PCT;
  crossFlips: CrossFlip[] = [];
  openCross: string | null = null;
  openRecipe: string | null = null;

  matches(name: string, category: string | null): boolean {
    const q = this.query.trim().toLowerCase();
    if (!q) return true;
    return name.toLowerCase().includes(q) || (category ?? '').toLowerCase().includes(q);
  }

  get visibleCurrencies(): FlipCurrencyLine[] {
    return this.currencies.filter((l) => this.matches(l.display_name, l.category));
  }

  get visibleLiquidItems(): FlipItemLine[] {
    return this.liquidItems.filter((l) => this.matches(l.name, l.category));
  }

  get visibleSnipes(): FlipItemLine[] {
    return this.snipes.filter((l) => this.matches(l.name, l.category));
  }

  denom = inject(DenomService);
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.load();
    this.loadPairs();
    this.api
      .getRecipes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (r) => (this.recipes = r.recipes), error: () => (this.recipes = []) });
  }

  /** "0.259 div", "6.2 c", "81 ex" - price in the currency the item mostly trades in. */
  inCurrency(amount: number | null, currency: string | null): string {
    if (amount === null || !currency) return '—';
    const short: Record<string, string> = { divine: 'div', chaos: 'c', exalted: 'ex' };
    return `${this.denom.formatNumber(amount)} ${short[currency] ?? currency}`;
  }

  currencyName(currency: string | null): string {
    const names: Record<string, string> = { divine: 'Divine Orbs', chaos: 'Chaos Orbs', exalted: 'Exalted Orbs' };
    return currency ? (names[currency] ?? currency) : 'the usual currency';
  }

  private loadPairs(): void {
    this.api
      .getPairs()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.pairs = p;
          this.recomputeCross();
        },
        error: () => (this.pairs = null)
      });
  }

  recomputeCross(): void {
    if (!this.pairs) return;
    this.crossFlips = rankCrossFlips(
      computeCrossFlips(this.pairs.items, this.pairs.rates, {
        minPnlPct: this.crossMinPnl,
        minVolume: this.crossMinVolume
      })
    );
  }

  crossKey(f: CrossFlip): string {
    return `${f.item.item_id}:${f.buy}`;
  }

  toggleCross(f: CrossFlip): void {
    const k = this.crossKey(f);
    this.openCross = this.openCross === k ? null : k;
  }

  crossSteps(f: CrossFlip) {
    return this.pairs ? flipSteps(f, this.pairs.rates) : null;
  }

  curShort(c: BaseCurrency | string): string {
    return ({ divine: 'div', chaos: 'c', exalted: 'ex' } as Record<string, string>)[c] ?? c;
  }

  recipeKey(r: RecipeFlip): string {
    return `${r.fromId}>${r.toId}`;
  }

  toggleRecipe(r: RecipeFlip): void {
    const k = this.recipeKey(r);
    this.openRecipe = this.openRecipe === k ? null : k;
  }

  load(): void {
    this.loading = true;
    this.api
      .getFlips({
        minChange: this.minChange,
        minVolume: this.minVolume,
        minListings: this.minListings,
        maxListings: this.maxListings,
        limit: 30
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.currencies = res.currencies;
          this.liquidItems = res.liquidItems;
          this.snipes = res.items;
          this.loading = false;
        },
        error: (err) => {
          this.error = err.message ?? 'Failed to load';
          this.loading = false;
        }
      });
  }

  fmtPct(v: number | null | undefined): string {
    if (v === null || v === undefined) return '—';
    return `${v > 0 ? '+' : ''}${v}%`;
  }

  fmtHeld(v: number | null | undefined): string {
    return v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`;
  }

  fmtVolume(divine: number | null): string {
    if (divine === null) return '—';
    const v = this.denom.convert(divine) ?? 0;
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
    return this.denom.formatNumber(v);
  }
}
