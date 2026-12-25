import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, signal,
  untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ErrorCode } from '../../../../shared/api';
import type { NewAnswer, QuizSession, SessionResult } from '../../../../shared/quiz';
import { Api } from '../api';
import { Failure } from '../failure';
import { MissReason } from '../mistakes/miss-reason';
import { Moments } from '../moments';
import { Question } from '../question/question';
import { RichText } from '../question/rich-text';
import { Session } from '../session';
import { Explanation } from './explanation';
import { Problem } from './problem';
import { ReportProblem } from './report-problem';
import { dropUnsent, keepUnsent, readUnsent } from './unsent';

/** After these replies, sending the same answer again would change nothing. */
const settled: ErrorCode[] = ['invalid', 'question_withdrawn', 'session_finished', 'not_found'];
const oneHour = 3_600_000;

/**
 * Shows a practice one question at a time, then the score. A tap on an option sends the answer. The place
 * is also in the address, and an answer on its way is kept in the browser, so a refresh loses nothing.
 */
@Component({
  imports: [Explanation, MissReason, Problem, Question, ReportProblem, RichText, RouterLink],
  selector: 'app-player',
  template: `
    <main class="screen">
      @if (results(); as results) {
        <h1 #heading tabindex="-1" [attr.aria-describedby]="skipped() ? 'skipped' : null">{{
          results.answered ? 'You got ' + results.correct + ' of ' + results.answered : 'Nothing left to practise here'
        }}</h1>
        @if (skipped()) {
          <p id="skipped" class="soft">That question was withdrawn, so it was skipped.</p>
        }
        <!-- A lesson puts its own button here instead. -->
        <ng-content>
          <a routerLink="/">Back to Today</a>
          <a routerLink="/mistakes">Mistake Notebook</a>
        </ng-content>
      } @else if (question(); as current) {
        <h1 #heading tabindex="-1" [attr.aria-describedby]="skipped() ? 'skipped' : null"
          >Question {{ index() + 1 }} of {{ questions().length }}</h1>
        @if (skipped()) {
          <p id="skipped" class="soft">That question was withdrawn, so it was skipped.</p>
        }
        @for (item of [current]; track item.id) {
          <app-question
            [question]="item" [result]="feedback() ?? null" [chosen]="chosen()" (chosenChange)="answer($event)"
          />
        }
        <p #status class="status" role="status" tabindex="-1">
          @if (feedback(); as feedback) {
            @if (feedback.correct) {
              Correct
            } @else {
              Not correct. The correct answer is: <app-rich-text [text]="correctAnswer()" />
            }
          } @else if (saving()?.trying) {
            Checking your answer…
          }
        </p>
        @if (feedback()?.xp; as xp) {
          <p class="soft">+{{ xp }} XP</p>
        }
        @if (feedback(); as feedback) {
          <app-explanation [question]="current" [explanation]="feedback" />
          @if (!feedback.correct) {
            @for (item of [current]; track item.id) {
              <app-miss-reason [questionId]="item.id" [reason]="feedback.reason" />
            }
          }
        }
        @if (failure(); as failure) {
          <app-problem [failure]="failure" />
        }
        @if (feedback()) {
          @if (nextId()) {
            <button type="button" (click)="next()">Next question</button>
          } @else {
            <button type="button" [attr.aria-disabled]="finishing()" (click)="seeResults()">
              {{ finishing() ? 'Opening…' : 'See results' }}
            </button>
          }
        } @else if (saving()?.again) {
          <button type="button" [attr.aria-disabled]="saving()?.trying" (click)="tryAgain()">Try again</button>
        }
        @for (item of [current]; track item.id) {
          <app-report-problem [questionId]="item.id" [version]="item.version" />
        }
      } @else if (failure(); as failure) {
        <h1>The practice could not load</h1>
        <app-problem [failure]="failure" />
        <button type="button" (click)="load(id())">Try again</button>
      } @else {
        <p role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    /* Keeps its line while it is empty, so the screen does not jump when the text comes. */
    .status {
      min-height: 1.5em;
      font-size: 1.125rem;
      font-weight: 650;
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
  private readonly status = viewChild<ElementRef<HTMLElement>>('status');

  private readonly quiz = signal<QuizSession | null>(null);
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
  protected readonly correctAnswer = computed(
    () => this.question()?.options.find((o) => o.position === this.feedback()?.answer)?.body ?? '',
  );
  /** The first question without an answer. */
  protected readonly nextId = computed(() => this.questions().find((q) => !this.quiz()?.feedback[q.id])?.id);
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
  }

  protected async load(id: string): Promise<void> {
    this.quiz.set(null);
    this.place.set(null);
    this.results.set(null);
    this.failure.set(null);
    this.saving.set(null);
    this.skipped.set(false);
    this.finishing.set(false);
    try {
      const quiz = await this.api.session(id);
      if (this.isGone(id)) return;
      this.quiz.set(quiz);
      const has = (questionId: string) => quiz.questions.some((q) => q.id === questionId);

      const unsent = readUnsent(id);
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
    this.focus(this.heading);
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
      this.saving.set(null);
      if (again) this.focus(this.status); // "Try again" is gone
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
      this.focus(this.heading);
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

  private focus(target: () => ElementRef<HTMLElement> | undefined): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
