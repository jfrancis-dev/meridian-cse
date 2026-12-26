import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, signal,
  untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BusyLabel } from '../busy-label';
import type { Feedback, NewAnswer, QuizSession, SessionResult } from '../../../../shared/quiz';
import { Api } from '../api';
import { Failure } from '../failure';
import { Moments } from '../moments';
import { Question } from '../question/question';
import { Session } from '../session';
import { BackLink } from '../back-link';
import { Problem } from './problem';
import { ReportProblem } from './report-problem';
import { ResultPanel } from './result-panel';
import { Results } from './results';
import { dropUnsent, keepUnsent, readUnsent, settled } from './unsent';

const oneHour = 3_600_000;

/**
 * Shows a practice one question at a time, then the score. A tap on an option sends the answer. The place
 * is also in the address, and an answer on its way is kept in the browser, so a refresh loses nothing.
 */
@Component({
  imports: [BusyLabel, Problem, Question, ReportProblem, ResultPanel, Results, RouterLink, BackLink],
  selector: 'app-player',
  template: `
    <main class="screen" [class.asking]="!results() && question()" [class.wide]="!results() && question()?.stimulus">
      @if (results(); as results) {
        <!-- A lesson is not finished yet, so it puts its way out here. -->
        <ng-content select="app-back-link" />
        <h1 #heading tabindex="-1" [attr.aria-describedby]="skipped() ? 'skipped' : null">{{ titleOf(results) }}</h1>
        @if (skipped()) {
          <p id="skipped" class="soft">That question was withdrawn, so it was skipped.</p>
        }
        @if (results.answered) {
          <app-results
            [questions]="questions()" [feedback]="quiz()?.feedback ?? {}" [cards]="cards()" [subtests]="results.subtests"
            [boss]="results.boss && results"
          />
        }
        <!-- A lesson puts its own button here instead. -->
        <ng-content>
          @if (isBoss()) {
            <a class="main" routerLink="/path">Back to the Path</a>
          } @else {
            <a class="main" routerLink="/">Back to Today</a>
          }
          <a class="tile" routerLink="/mistakes">Mistake Notebook</a>
        </ng-content>
      } @else {
        <div class="top">
          <app-back-link />
          @if (question()) {
            <h1 #heading tabindex="-1" [attr.aria-describedby]="skipped() ? 'skipped' : null"
              >Question {{ index() + 1 }} of {{ questions().length }}</h1>
            @if (isBoss()) {
              <p class="hits">Hits: {{ hits() }}</p>
            } @else {
              <div class="bar" aria-hidden="true"><div [style.width.%]="((index() + 1) / questions().length) * 100"></div></div>
            }
          }
        </div>
        @if (question(); as current) {
          @if (skipped()) {
            <p id="skipped" class="soft">That question was withdrawn, so it was skipped.</p>
          }
          @for (item of [current]; track item.id) {
            <app-question
              [class.split]="item.stimulus" [question]="item" [result]="feedback() ?? null"
              [chosen]="chosen()" (chosenChange)="answer($event)"
            >
              <app-report-problem [questionId]="item.id" [version]="item.version" />
              <app-result-panel
                [question]="item" [feedback]="feedback() ?? null"
                [checking]="!!saving()?.trying" [failed]="!!failure() || !!saving()?.again"
              >
                @if (failure(); as failure) {
                  <app-problem [failure]="failure" />
                }
                @if (feedback()) {
                  @if (nextId()) {
                    <button type="button" (click)="next()">Next question</button>
                  } @else {
                    <button type="button" [attr.aria-disabled]="finishing()" (click)="seeResults()">
                      <app-busy-label label="See results" [busy]="finishing()" />
                    </button>
                  }
                } @else if (saving()?.again) {
                  <button type="button" [attr.aria-disabled]="saving()?.trying" (click)="tryAgain()">Try again</button>
                }
              </app-result-panel>
            </app-question>
          }
        } @else if (failure(); as failure) {
          <h1>The practice could not load</h1>
          <app-problem [failure]="failure" />
          <button type="button" (click)="load(id())">Try again</button>
        } @else {
          <p role="status">Getting things ready…</p>
        }
      }
    </main>
  `,
  styles: `
    main {
      gap: 0.75rem;
      padding-top: max(0.75rem, env(safe-area-inset-top));
    }
    /* On a phone the question fills the screen, so that the result is at the bottom of it. */
    .asking {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      min-height: 100svh;
    }
    .asking:has(app-result-panel.open) {
      padding-bottom: 0;
      overflow: clip; /* or the page would be longer while the result slides in */
    }
    app-question {
      flex: 1;
    }
    .top h1 {
      font-size: 1rem;
    }
    .bar {
      flex: 1 1 2rem;
      height: 0.5rem;
    }
    /* Wide enough for 10, so that a hit moves nothing. */
    .hits {
      min-width: 4.5rem;
      margin-left: auto;
      text-align: right;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
    }
    app-result-panel app-problem {
      scroll-margin-block: 0.5rem;
    }
    /* Now the page scrolls, and the buttons at the bottom must not cover it. */
    app-result-panel.explained app-problem {
      scroll-margin-bottom: 5rem;
    }
    @media (max-height: 30rem) {
      app-result-panel app-problem {
        scroll-margin-bottom: 5rem;
      }
    }
    app-result-panel button {
      flex: 1 1 auto;
    }
    @media (min-width: 48rem) {
      .asking {
        min-height: 0;
      }
      .wide {
        width: min(100%, 72rem);
      }
    }
    @media (min-width: 48rem) and (min-height: 45rem) {
      main {
        padding-top: 3rem;
      }
    }
    /* A text already says that these are busy, so they stay easy to read. */
    button[aria-disabled='true'] {
      opacity: 1;
    }
  `,
})
export class Player {
  /** Both come from the address: /practice/:id?q=<question id>. `q` is read only when the practice loads. */
  readonly id = input.required<string>();
  readonly q = input<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly moments = inject(Moments);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly panel = viewChild(ResultPanel);

  protected readonly quiz = signal<QuizSession | null>(null);
  /** The id of the question on the screen. */
  private readonly place = signal<string | null>(null);
  private shownAt = 0;
  protected readonly results = signal<SessionResult | null>(null);
  protected readonly failure = signal<Failure | null>(null);
  protected readonly skipped = signal(false);
  protected readonly finishing = signal(false);
  /** The answer that is not saved yet. `again` is true once the automatic tries have failed. */
  protected readonly saving = signal<{ answer: NewAnswer; trying: boolean; again: boolean } | null>(null);

  protected readonly questions = computed(() => this.quiz()?.questions ?? []);
  protected readonly index = computed(() => this.questions().findIndex((q) => q.id === this.place()));
  protected readonly question = computed(() => this.questions()[this.index()]);
  protected readonly feedback = computed(() => this.quiz()?.feedback[this.place() ?? '']);
  /** The first question without an answer. */
  protected readonly nextId = computed(() => this.questions().find((q) => !this.quiz()?.feedback[q.id])?.id);
  protected readonly isBoss = computed(() => this.quiz()?.kind === 'boss');
  protected readonly hits = computed(() => Object.values(this.quiz()?.feedback ?? {}).filter((f) => f.correct).length);
  /** The questions she answered since the practice loaded. */
  private readonly answeredNow = signal<string[]>([]);
  /** Only the reply to an answer says exactly what it did to a card, a practice opened again does not. */
  protected readonly cards = computed(() => {
    const answered = Object.entries(this.quiz()?.feedback ?? {});
    if (answered.some(([id]) => !this.answeredNow().includes(id))) return null;
    const count = (card: Feedback['card']) => answered.filter(([, feedback]) => feedback.card === card).length;
    return { cracked: count('cracked'), gold: count('mastered') };
  });
  /** Goes back to null with each new question. */
  protected readonly chosen = linkedSignal<string | null, number | null>({
    source: this.place,
    computation: () => null,
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
    this.destroyRef.onDestroy(() => this.moments.report({ kind: 'left' }));
  }

  protected async load(id: string): Promise<void> {
    this.quiz.set(null);
    this.answeredNow.set([]);
    this.place.set(null);
    this.results.set(null);
    this.failure.set(null);
    this.saving.set(null);
    this.skipped.set(false);
    this.finishing.set(false);
    const before = readUnsent(id);
    try {
      const quiz = await this.api.session(id);
      if (this.isGone(id)) return;
      this.quiz.set(quiz);
      const has = (questionId: string) => quiz.questions.some((q) => q.id === questionId);

      // It may have been saved elsewhere while the practice loaded. Sending it again then brings its result.
      const unsent = readUnsent(id) ?? before;
      if (unsent && !quiz.finishedAt && has(unsent.questionId) && !quiz.feedback[unsent.questionId]) {
        this.show(unsent.questionId);
        this.chosen.set(unsent.chosen);
        void this.send(unsent);
        return;
      }
      if (unsent) dropUnsent(id, unsent.id);

      const q = this.q();
      const place = q && has(q) ? q : this.nextId();
      if (place && !quiz.finishedAt) this.show(place);
      else await this.finish();
    } catch (error) {
      if (!this.isGone(id)) await this.fail(error);
    }
  }

  /** True if she left, or opened another practice, while a request was on its way. */
  private isGone(id: string): boolean {
    return this.destroyRef.destroyed || id !== this.id();
  }

  /** Opens a question at its top, and lets a screen reader say its number. */
  private show(questionId: string): void {
    this.place.set(questionId);
    this.shownAt = performance.now();
    void this.router.navigate([], { queryParams: { q: questionId }, replaceUrl: true });
    this.focusHeading();
  }

  protected next(): void {
    const next = this.nextId();
    if (!this.feedback() || !next) return; // a second tap, after the next question has come
    this.skipped.set(false);
    this.failure.set(null);
    this.show(next);
  }

  protected answer(chosen: number | null): void {
    const questionId = this.place();
    if (chosen === null || !questionId || this.saving()) return;
    this.chosen.set(chosen);
    this.moments.report({ kind: 'picked' });
    const ms = Math.min(Math.round(performance.now() - this.shownAt), oneHour);
    const answer = { id: crypto.randomUUID(), questionId, chosen, ms };
    keepUnsent(this.id(), answer);
    void this.send(answer);
  }

  protected tryAgain(): void {
    const saving = this.saving();
    if (saving && !saving.trying) void this.send(saving.answer, true);
  }

  /** If she leaves meanwhile, this goes on, but it no longer changes what she sees. */
  private async send(answer: NewAnswer, again = false): Promise<void> {
    const id = this.id();
    this.failure.set(null);
    this.saving.set({ answer, trying: true, again });
    try {
      const feedback = await this.api.answer(id, answer);
      dropUnsent(id, answer.id);
      if (this.isGone(id)) return;
      this.quiz.update((quiz) => quiz && { ...quiz, feedback: { ...quiz.feedback, [answer.questionId]: feedback } });
      this.answeredNow.update((ids) => [...ids, answer.questionId]);
      this.saving.set(null);
      if (again) afterNextRender(() => this.panel()?.focusStatus(), { injector: this.injector }); // "Try again" is gone
      this.moments.report({ kind: feedback.correct ? 'correct' : 'missed', feedback });
      if (feedback.card) this.moments.report({ kind: feedback.card });
    } catch (error) {
      const code = error instanceof Failure ? error.code : 'unavailable';
      if (settled.includes(code)) dropUnsent(id, answer.id);
      if (this.isGone(id)) return;
      if (settled.includes(code)) this.saving.set(null);
      else this.saving.set({ answer, trying: false, again: true });

      if (code === 'question_withdrawn') await this.skip(answer.questionId);
      else if (code === 'session_finished') {
        this.skipped.set(false); // that note was about an earlier question
        await this.leaveQuestion();
      } else {
        if (code === 'invalid') this.chosen.set(null);
        await this.fail(error);
      }
    }
  }

  private async skip(questionId: string): Promise<void> {
    this.quiz.update((quiz) => quiz && { ...quiz, questions: quiz.questions.filter((q) => q.id !== questionId) });
    this.skipped.set(true);
    const next = this.nextId();
    if (next) this.show(next);
    else await this.leaveQuestion();
  }

  private leaveQuestion(): Promise<void> {
    this.place.set(null);
    return this.finish();
  }

  protected seeResults(): void {
    this.skipped.set(false); // she has answered another question since
    void this.finish();
  }

  protected titleOf({ answered, correct, boss }: SessionResult): string {
    if (!answered) return 'Nothing left to practise here';
    return boss?.won ? 'You beat the boss' : `You got ${correct} of ${answered}`;
  }

  /** Closes the practice and shows the score. Doing it twice changes nothing. */
  private async finish(): Promise<void> {
    if (this.finishing()) return;
    const id = this.id();
    this.failure.set(null);
    this.finishing.set(true);
    try {
      const results = await this.api.finish(id);
      if (this.isGone(id)) return;
      this.results.set(results);
      // Only when it ends now, not when she opens an old one again.
      if (results.boss?.won && !this.quiz()?.finishedAt) this.moments.report({ kind: 'bossBeaten' });
      this.focusHeading();
    } catch (error) {
      if (!this.isGone(id)) await this.fail(error);
    } finally {
      if (!this.isGone(id)) this.finishing.set(false);
    }
  }

  /** Shows a failure that this screen has no other answer to. */
  private async fail(error: unknown): Promise<void> {
    const failure = this.session.checkAccess(error);
    if (failure?.code === 'not_found') await this.router.navigateByUrl('/', { replaceUrl: true });
    else this.failure.set(failure);
  }

  private focusHeading(): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
}
