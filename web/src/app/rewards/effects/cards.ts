import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MistakeCard } from '../../../../../shared/mistakes';
import { Api } from '../../api';
import { BackLink } from '../../back-link';
import type { Failure } from '../../failure';
import { CardArt, stages } from '../../mistakes/card-art';
import { Problem } from '../../practice/problem';
import { RichText } from '../../question/rich-text';
import { Session } from '../../session';

/** Every mistake she has mastered, as a gold card. The more often she missed it, the finer the card. */
@Component({
  imports: [BackLink, CardArt, Problem, RichText, RouterLink],
  selector: 'app-cards',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link /></div>
      <h1 #heading tabindex="-1">My cards</h1>
      @if (!failure() && !inPlay()) {
        <app-card-art class="picture" />
      }
      <p role="status" class="message" [class.visually-hidden]="inPlay()">{{ summary() }}</p>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      } @else if (inPlay(); as inPlay) {
        <!-- The line above says it to a screen reader. -->
        <div class="stages" aria-hidden="true">
          @for (stage of inPlay; track stage.name) {
            <div class="panel">
              <app-card-art [stage]="$index" />
              <span class="soft">{{ stage.name }}</span>
              <strong>{{ stage.count }}</strong>
            </div>
          }
        </div>
        @if (gold().length > 0) {
          <ul class="cards">
            @for (card of gold(); track card.questionId) {
              <li>
                <a [routerLink]="['/mistakes', card.questionId]" [class]="'rare-' + card.stars.length">
                  <p class="soft">{{ card.topic.name }} · {{ card.skill.name }}</p>
                  <p class="stem"><app-rich-text [text]="card.stem" /></p>
                  <div class="gold">
                    <app-card-art stage="gold" />
                    <p class="missed">
                      <span class="stars" aria-hidden="true">{{ card.stars }}</span>
                      Missed {{ card.timesMissed }} {{ card.timesMissed === 1 ? 'time' : 'times' }}
                    </p>
                  </div>
                </a>
              </li>
            }
          </ul>
        } @else {
          <app-card-art class="picture" />
          <p class="message">Your gold cards will appear here. A card turns gold after 4 correct reviews in a row.</p>
        }
      }
    </main>
  `,
  styles: `
    .stages {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
    }
    .stages > div {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 0 0.75rem;
      padding: 0.625rem 0.75rem;
      line-height: 1.25;
    }
    .stages app-card-art {
      grid-row: 1 / span 2;
      height: 2.75rem;
    }
    .stages .soft {
      align-self: end;
      overflow-wrap: anywhere;
    }
    .stages strong {
      align-self: start;
      font-variant-numeric: tabular-nums;
    }
    @media (min-width: 48rem) {
      .stages {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }
    li a {
      --edge: var(--gold);
    }
    li a.rare-2 {
      border-width: 3px;
    }
    li a.rare-3 {
      border: 6px double var(--gold);
    }
    .stem {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
    }
    .gold {
      display: flex;
      align-items: center;
      gap: 1rem;
    }
    .gold app-card-art {
      flex: none;
      height: 3.5rem;
    }
    .missed {
      font-weight: 650;
    }
    .stars {
      color: var(--gold);
      letter-spacing: 0.1em;
    }
  `,
})
export class Cards {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly cards = signal<MistakeCard[] | null>(null);
  protected readonly failure = signal<Failure | null>(null);

  /** How many cards in play stand at each stage. Null until the cards are there. */
  protected readonly inPlay = computed(() => {
    const learning = this.cards()?.filter((card) => card.state === 'learning');
    return learning ? stages.map((name, streak) => ({ name, count: learning.filter((card) => card.streak === streak).length })) : null;
  });
  protected readonly summary = computed(() => {
    if (this.failure()) return '';
    return this.inPlay()?.map(({ name, count }) => `${name} ${count}`).join(' · ') ?? 'Getting things ready…';
  });
  /** The rarest first. */
  protected readonly gold = computed(() =>
    (this.cards() ?? [])
      .filter((card) => card.state === 'mastered')
      .sort((a, b) => b.timesMissed - a.timesMissed)
      .map((card) => ({ ...card, stars: '★'.repeat(Math.min(Math.max(card.timesMissed, 1), 3)) })),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      const { mistakes } = await this.api.mistakes({});
      if (!this.destroyRef.destroyed) this.cards.set(mistakes);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    }
  }
}
