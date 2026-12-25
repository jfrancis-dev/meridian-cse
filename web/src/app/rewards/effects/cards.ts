import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MistakeCard } from '../../../../../shared/mistakes';
import { Api } from '../../api';
import type { Failure } from '../../failure';
import { Problem } from '../../practice/problem';
import { RichText } from '../../question/rich-text';
import { Session } from '../../session';

/** What a card in play is called after 0 to 3 correct reviews in a row. */
const stages = ['New', 'Cracked', 'Cracked twice', 'Nearly broken'];

/** Every mistake she has mastered, as a gold card. The more often she missed it, the finer the card. */
@Component({
  imports: [Problem, RichText, RouterLink],
  selector: 'app-cards',
  template: `
    <main class="screen">
      <h1 #heading tabindex="-1">My cards</h1>
      <a routerLink="/">Back to Today</a>
      <p role="status">{{ summary() }}</p>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      } @else if (cards()) {
        @if (gold().length > 0) {
          <ul>
            @for (card of gold(); track card.questionId) {
              <li>
                <a [routerLink]="['/mistakes', card.questionId]" [class]="'rare-' + card.stars.length">
                  <p class="soft">{{ card.topic.name }} · {{ card.skill.name }}</p>
                  <p class="stem"><app-rich-text [text]="card.stem" /></p>
                  <p class="missed">
                    <span class="stars" aria-hidden="true">{{ card.stars }}</span>
                    Missed {{ card.timesMissed }} {{ card.timesMissed === 1 ? 'time' : 'times' }}
                  </p>
                </a>
              </li>
            }
          </ul>
        } @else {
          <p>Your gold cards will appear here. A card turns gold after 4 correct reviews in a row.</p>
        }
      }
    </main>
  `,
  styles: `
    :host {
      --gold: #7a5600;
    }
    @media (prefers-color-scheme: dark) {
      :host {
        --gold: #f0c75e;
      }
    }
    ul {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.5rem;
      padding: 1rem;
      border: 1px solid var(--gold);
      border-radius: 0.75rem;
      background: var(--card);
      color: var(--ink);
      font-weight: 400;
      overflow-wrap: anywhere;
      text-decoration: none;
    }
    li a.rare-2 {
      border-width: 3px;
    }
    li a.rare-3 {
      border: 6px double var(--gold);
      box-shadow: 0 0 0.75rem var(--gold);
    }
    .stem {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      text-decoration: underline;
      text-decoration-color: var(--accent);
      text-underline-offset: 0.2em;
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

  protected readonly summary = computed(() => {
    if (this.failure()) return '';
    const inPlay = this.cards()?.filter((card) => card.state === 'learning');
    if (!inPlay) return 'Getting things ready…';
    return stages
      .map((name, streak) => `${name} ${inPlay.filter((card) => card.streak === streak).length}`)
      .map((part) => part.replaceAll(' ', '\u00a0')) // a line breaks only between two of them
      .join(' · ');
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
