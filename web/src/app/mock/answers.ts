import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MockAnswers } from '../../../../shared/mock';
import { Api } from '../api';
import { BackLink } from '../back-link';
import { CardArt } from '../mistakes/card-art';
import type { Failure } from '../failure';
import { Explanation } from '../practice/explanation';
import { Problem } from '../practice/problem';
import { Question } from '../question/question';
import { Session } from '../session';
import { Numbers } from './numbers';

type Group = 'misses' | 'blank' | 'all';
const groups: { id: Group; name: string }[] = [{ id: 'misses', name: 'Misses' }, { id: 'blank', name: 'Blank' }, { id: 'all', name: 'All' }];
const signs = { right: '✓', wrong: '✗', blank: '–' };

/**
 * The answers of a mock that has ended: a list of numbers, and one question with its explanation. It never draws more than
 * one question, so that 150 passages and charts don't fill the memory of a phone.
 */
@Component({
  imports: [BackLink, CardArt, Explanation, Numbers, Problem, Question, RouterLink],
  selector: 'app-mock-answers',
  template: `
    <main class="screen">
      @if (answers()) {
        @if (question(); as one) {
          @let solved = one.solved;
          <div class="top">
            <button type="button" class="back" (click)="show(null)"><span aria-hidden="true">← </span>All answers</button>
            <p class="soft place">{{ place() }}</p>
          </div>
          <h1 #heading tabindex="-1">Question {{ one.number }}</h1>
          @for (item of [one.question]; track item.id) {
            <div class="halves">
              <div>
                @if (solved.chosen === null) {
                  <p>You left this blank.</p>
                }
                <app-question [question]="item" [result]="solved" />
              </div>
              <div>
                <app-explanation [question]="item" [explanation]="solved" />
                @if (one.kind === 'wrong') {
                  <a [routerLink]="['/mistakes', item.id]">Its card, where you can save the reason</a>
                }
              </div>
            </div>
          }
          <nav class="steps" aria-label="Questions">
            <button type="button" class="quiet" [attr.aria-disabled]="index() === 0" (click)="go(-1)">Previous</button>
            @if (index() < shown().length - 1) {
              <button type="button" (click)="go(1)">Next</button>
            } @else {
              <button type="button" (click)="show(null)">Back to the list</button>
            }
          </nav>
        } @else {
          <div class="top"><app-back-link [to]="['/mock', id()]" name="Your result" /></div>
          <h1 #heading tabindex="-1">Your answers</h1>
          <div class="groups" role="group" aria-label="Which questions">
            @for (one of groups; track one.id) {
              @let count = of(one.id).length;
              <button
                type="button" class="quiet" [attr.aria-pressed]="group() === one.id" [attr.aria-disabled]="count === 0"
                (click)="count === 0 || pick(one.id)"
              >{{ one.name }} {{ count }}</button>
            }
          </div>
          <app-numbers [numbers]="shown()" [legend]="legend" (picked)="show($event)" />
        }
      } @else if (failure(); as failure) {
        <div class="top"><app-back-link [to]="['/mock', id()]" name="Your result" /></div>
        <h1>Your answers could not load</h1>
        <app-problem [failure]="failure" />
        <button type="button" (click)="load(id())">Try again</button>
      } @else {
        <app-card-art class="picture" />
        <p class="message" role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    .halves {
      flex: 1;
    }
    /* It changes only what this screen shows, so it is a button that looks like the way back. */
    button.back {
      min-height: 0;
      border: 0;
      background: none;
      box-shadow: none;
      color: var(--accent);
    }
    .place {
      margin-left: auto;
    }
    .groups {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .groups button {
      flex: 1 1 auto;
      padding-inline: 0.75rem;
    }
    .groups [aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--muted);
    }
    .groups [aria-disabled='true'] {
      cursor: default;
    }
  `,
})
export class Answers {
  /** All from the address: /mock/:id/answers?show=<misses | blank | all>&q=<question id>. */
  readonly id = input.required<string>();
  /** The group. Without a good one, it is the first that isn't empty. */
  readonly showing = input<string>(undefined, { alias: 'show' });
  /** Without a question of the group, the list is there. */
  readonly q = input<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly answers = signal<MockAnswers | null>(null);
  protected readonly failure = signal<Failure | null>(null);

  protected readonly groups = groups;
  protected readonly legend = [
    { sign: signs.right, text: 'Right' }, { sign: signs.wrong, text: 'Wrong' }, { sign: signs.blank, text: 'Blank' },
  ];
  /** Every question with its number in the exam. */
  private readonly all = computed(() => {
    const { questions, solved } = this.answers() ?? { questions: [], solved: {} };
    return questions.map((question) => {
      const its = solved[question.id]!; // the server sends one for each question
      const kind = its.chosen === null ? 'blank' : its.correct ? 'right' : 'wrong';
      return { id: question.id, number: its.number, name: `Question ${its.number}, ${kind}`, sign: signs[kind], kind, question, solved: its };
    });
  });
  protected readonly group = computed<Group>(() => {
    const wanted = groups.find(({ id }) => id === this.showing());
    return [wanted, ...groups].find((one) => one && this.of(one.id).length > 0)?.id ?? 'all';
  });
  protected readonly shown = computed(() => this.of(this.group()));
  protected readonly index = computed(() => this.shown().findIndex(({ id }) => id === this.q()));
  protected readonly question = computed(() => this.shown()[this.index()]);
  protected readonly place = computed(() => {
    const count = this.shown().length;
    const what = this.group() === 'misses' ? (count === 1 ? 'miss' : 'misses') : count === 1 ? 'question' : 'questions';
    return `${this.index() + 1} of ${count} ${this.group() === 'blank' ? 'blank ' : ''}${what}`;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected of(group: Group) {
    return this.all().filter(({ kind }) => group === 'all' || kind === (group === 'misses' ? 'wrong' : 'blank'));
  }

  protected async load(id: string): Promise<void> {
    const isGone = () => this.destroyRef.destroyed || id !== this.id();
    this.answers.set(null);
    this.failure.set(null);
    try {
      const answers = await this.api.mockAnswers(id);
      if (isGone()) return;
      this.answers.set(answers);
      this.focusHeading();
    } catch (error) {
      if (isGone()) return;
      const failure = this.session.checkAccess(error);
      // Not ended yet, or not hers. The screen of the mock knows what to do.
      if (failure?.code === 'not_found') await this.router.navigate(['/mock', id], { replaceUrl: true });
      else this.failure.set(failure);
    }
  }

  /** Opens a question of the group, or the list. */
  protected async show(q: string | null): Promise<void> {
    await this.address({ show: this.group(), q });
    if (!this.destroyRef.destroyed) this.focusHeading();
  }

  /** The list stays, so the focus stays on the button. */
  protected pick(group: Group): void {
    void this.address({ show: group, q: null });
  }

  protected go(step: 1 | -1): void {
    const next = this.shown()[this.index() + step];
    if (next) void this.show(next.id);
  }

  private address(queryParams: { show: Group; q: string | null }): Promise<boolean> {
    return this.router.navigate([], { queryParams, replaceUrl: true });
  }

  private focusHeading(): void {
    afterNextRender(
      () => {
        document.documentElement.scrollTop = 0;
        this.heading()?.nativeElement.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
