import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MistakeFilter, MistakeList, MistakeState as State } from '../../../../shared/mistakes';
import { Api } from '../api';
import { BackLink } from '../back-link';
import type { Failure } from '../failure';
import { Problem } from '../practice/problem';
import { StartPractice } from '../practice/start-practice';
import { RichText } from '../question/rich-text';
import { Session } from '../session';
import { CardArt } from './card-art';
import { reasons } from './miss-reason';
import { MistakeState } from './mistake-state';

const states: { value: State; label: string }[] = [
  { value: 'learning', label: 'Learning' },
  { value: 'mastered', label: 'Mastered' },
  { value: 'retired', label: 'Withdrawn' },
];

/** The value from the address, or undefined if it is not one of these. */
const known = <T>(all: { value: T }[], value: unknown) => all.find((item) => item.value === value)?.value;

/** The Mistake Notebook: every question she missed. The filters are in the address, so a refresh keeps them. */
@Component({
  imports: [BackLink, CardArt, MistakeState, Problem, RichText, RouterLink, StartPractice],
  selector: 'app-notebook',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link /></div>
      <h1 #heading tabindex="-1">Mistake Notebook</h1>
      @let all = list();
      @if (all && all.due > 0) {
        <app-start-practice kind="review" [quiet]="failure() !== null" [label]="'Start reviews (' + all.due + ' due)'" />
      }
      @if (all && all.topics.length > 0) {
        <div class="filters">
          <label>
            Topic
            <select (change)="choose({ topic: value($event), skill: null })">
              <option value="" [selected]="!filter().topic">All topics</option>
              @for (topic of all.topics; track topic.id) {
                <option [value]="topic.id" [selected]="topic.id === filter().topic">{{ topic.name }}</option>
              }
            </select>
          </label>
          @if (skills(); as skills) {
            <label>
              Skill
              <select (change)="choose({ skill: value($event) })">
                <option value="" [selected]="!filter().skill">All skills</option>
                @for (skill of skills; track skill.id) {
                  <option [value]="skill.id" [selected]="skill.id === filter().skill">{{ skill.name }}</option>
                }
              </select>
            </label>
          }
          <label>
            Reason
            <select (change)="choose({ reason: value($event) })">
              <option value="" [selected]="!filter().reason">All reasons</option>
              @for (item of reasons; track item.value) {
                <option [value]="item.value" [selected]="item.value === filter().reason">{{ item.label }}</option>
              }
            </select>
          </label>
          <label>
            State
            <select (change)="choose({ state: value($event) })">
              <option value="" [selected]="!filter().state">All states</option>
              @for (item of states; track item.value) {
                <option [value]="item.value" [selected]="item.value === filter().state">{{ item.label }}</option>
              }
            </select>
          </label>
        </div>
      }
      @let empty = !failure() && !all?.mistakes?.length;
      @if (empty) {
        <app-card-art class="picture" />
      }
      <p role="status" [class.message]="empty">{{ summary() }}</p>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load(filter())">Try again</button>
      } @else {
        @if (all && all.topics.length > 0 && filtered()) {
          <a routerLink="/mistakes" [class.alone]="empty" (click)="heading.focus()">Show all</a>
        }
        @if (all && all.mistakes.length > 0) {
          <ul class="cards">
            @for (mistake of all.mistakes; track mistake.questionId) {
              <li>
                <a [routerLink]="['/mistakes', mistake.questionId]" queryParamsHandling="preserve">
                  <p class="soft">{{ mistake.topic.name }} · {{ mistake.skill.name }}</p>
                  <p class="stem"><app-rich-text [text]="mistake.stem" /></p>
                  <app-mistake-state [mistake]="mistake" />
                  @let reason = labelOf(mistake.reason);
                  @if (reason || mistake.timesMissed > 1) {
                    <p class="soft facts">
                      @if (reason) {
                        <span>Reason: {{ reason }}</span>
                      }
                      @if (mistake.timesMissed > 1) {
                        <span>Missed {{ mistake.timesMissed }} times</span>
                      }
                    </p>
                  }
                </a>
              </li>
            }
          </ul>
        }
      }
    </main>
  `,
  styles: `
    .alone {
      justify-self: center;
    }
    .filters {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
    }
    /* Three of them: "Topic" has the longest names. */
    .filters label:first-child:nth-last-child(3) {
      grid-column: 1 / -1;
    }
    @media (min-width: 48rem) {
      .filters {
        grid-template-columns: none;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
      }
      .filters label:first-child:nth-last-child(3) {
        grid-column: auto;
      }
      .facts {
        padding-left: 3.625rem; /* below the words of the state */
      }
    }
    label {
      display: grid;
      align-content: start;
      gap: 0.25rem;
      font-weight: 650;
    }
    select {
      width: 100%;
      text-overflow: ellipsis;
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 1rem;
    }
    .stem {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
    }
  `,
})
export class Notebook {
  /** All four come from the address. The same name twice there gives a list, which counts as nothing. */
  readonly topic = input<unknown>();
  readonly skill = input<unknown>();
  readonly reason = input<unknown>();
  readonly state = input<unknown>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly reasons = reasons;
  protected readonly states = states;
  protected readonly list = signal<MistakeList | null>(null);
  protected readonly loading = signal(true);
  protected readonly failure = signal<Failure | null>(null);

  protected readonly filter = computed((): MistakeFilter => {
    const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
    const topic = text(this.topic());
    return {
      topic,
      skill: topic && text(this.skill()), // it shows only below its topic
      reason: known(reasons, this.reason()),
      state: known(states, this.state()),
    };
  });
  protected readonly filtered = computed(() => Object.values(this.filter()).some((value) => value !== undefined));
  protected readonly skills = computed(() => this.list()?.topics.find((t) => t.id === this.filter().topic)?.skills);
  protected readonly summary = computed(() => {
    const list = this.list();
    if (this.loading()) return 'Getting things ready…';
    if (this.failure() || !list) return '';
    if (list.topics.length === 0) return 'Questions you miss will appear here.';
    const count = list.mistakes.length;
    if (count === 0) return 'No mistakes match.';
    return count === 1 ? '1 mistake' : `${count} mistakes`;
  });

  constructor() {
    // A screen reader says where she is. Only on opening: a filter keeps the focus.
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const filter = this.filter();
      untracked(() => void this.load(filter));
    });
  }

  protected labelOf(reason: string | null): string | undefined {
    return reasons.find((item) => item.value === reason)?.label;
  }

  protected value(event: Event): string | null {
    return (event.target as HTMLSelectElement).value || null;
  }

  /** Changes the address, and that loads the list. Back then leaves the notebook in one step. */
  protected choose(filter: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams: filter, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected async load(filter: MistakeFilter): Promise<void> {
    /** True if she left, or a newer filter has replaced this one, so the reply no longer matters. */
    const isOld = () => this.destroyRef.destroyed || filter !== this.filter();
    this.loading.set(true);
    this.failure.set(null);
    try {
      const list = await this.api.mistakes(filter);
      if (isOld()) return;
      this.list.set(list);
    } catch (error) {
      if (isOld()) return;
      this.failure.set(this.session.checkAccess(error));
    }
    this.loading.set(false);
  }
}
