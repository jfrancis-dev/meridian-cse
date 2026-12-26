import { Component, computed, input, signal } from '@angular/core';
import { Room } from '../../room';
import { type Ask, Asks } from './asks';
import { puzzleStyles } from './puzzle-styles';

export interface ScenarioStep {
  prompt: string;
  /** The case at the start. */
  facts: { name: string; text: string }[];
  /** `change` replaces the text of one fact, by its place from 0, when this question begins. */
  asks: (Ask & { change?: { fact: number; text: string } })[];
}

/** She judges a case, then one fact changes and she judges it again. So she sees which fact decides. */
@Component({
  imports: [Asks, Room],
  selector: 'app-scenario',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel" role="group" aria-label="The case">
          @for (fact of shown(); track $index) {
            <app-room [problems]="linesAt()[$index]!" [class.changed]="fact.changed">
              <p class="fact"><b>{{ nameOf(fact) }}</b> {{ fact.text }}</p>
            </app-room>
          }
        </div>
      </div>
      <div>
        <app-asks [asks]="step().asks" [(index)]="part" />
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      .panel {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 0.5rem;
      }
      /* The line is always there, so that a change gives no fact another width. */
      app-room {
        padding-inline-start: 0.5rem;
        border-inline-start: 0.25rem solid transparent;
        overflow-wrap: anywhere;
      }
      .changed {
        border-color: var(--accent);
        animation: arrive 260ms ease-out;
      }
      @keyframes arrive {
        from {
          transform: translateY(0.375rem);
        }
      }
      /* As bold as its room. */
      b {
        font-weight: 600;
      }
    `,
  ],
})
export class Scenario {
  readonly step = input.required<ScenarioStep>();

  /** The place of the current question. */
  protected readonly part = signal(0);
  /** The case at each question. */
  private readonly cases = computed(() => {
    let facts = this.step().facts;
    return this.step().asks.map(({ change }) => {
      if (change) facts = facts.map((fact, place) => (place === change.fact ? { ...fact, text: change.text } : fact));
      return facts.map((fact, place) => ({ ...fact, changed: place === change?.fact }));
    });
  });
  protected readonly shown = computed(() => this.cases()[this.part()]!);
  /** Every line that each fact can have, so that nothing moves when one changes. */
  protected readonly linesAt = computed(() =>
    this.step().facts.map((_, place) => [...new Set(this.cases().map((facts) => `${nameOf(facts[place]!)} ${facts[place]!.text}`))]),
  );
  protected readonly nameOf = nameOf;
}

const nameOf = ({ name, changed }: { name: string; changed: boolean }) => (changed ? `${name} (changed):` : `${name}:`);
