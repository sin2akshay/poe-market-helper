import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiService } from './core/api.service';
import { Denom, DenomService } from './core/denom.service';
import { Summary } from './core/models';
import { ageLabel, isStale } from './core/data-age';

@Component({
  changeDetection: ChangeDetectionStrategy.Default,
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit {
  readonly denoms: Denom[] = ['exalted', 'chaos', 'divine'];
  summary = signal<Summary | null>(null);
  /** Ticks each minute so the age in the header stays true on a tab left open. */
  now = signal(Date.now());
  readonly ageLabel = ageLabel;
  readonly isStale = isStale;
  denom = inject(DenomService);
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const tick = setInterval(() => this.now.set(Date.now()), 60_000);
    this.destroyRef.onDestroy(() => clearInterval(tick));
    this.api.getSummary().subscribe((s) => {
      this.summary.set(s);
      this.denom.setRates({
        chaosPerDivine: s.chaosPerDivine,
        exaltedPerDivine: (s as Summary & { exaltedPerDivine?: number }).exaltedPerDivine ?? null
      });
    });
  }

  label(d: Denom): string {
    return d === 'exalted' ? 'Exalted' : d === 'chaos' ? 'Chaos' : 'Divine';
  }
}
