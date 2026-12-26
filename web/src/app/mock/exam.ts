import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MockResult, MockState } from '../../../../shared/mock';
import { merge, type DraftChange, type DraftEntry } from '../../../../shared/mock-rules';
import type { PublicQuestion } from '../../../../shared/question';
import { Api } from '../api';
import { BusyLabel } from '../busy-label';
import type { Failure } from '../failure';
import { Moments } from '../moments';
import { Problem } from '../practice/problem';
import { Question } from '../question/question';
import { Room } from '../room';
import { Session } from '../session';
import { TodayLink } from '../today-link';
import { AllQuestions } from './all-questions';
import { MockClock } from './clock';
import { Grading } from './grading';
import { Saver } from './saver';

/** How long to wait before each new try, in milliseconds. The last one repeats. */
const delays = [2000, 4000, 8000, 15_000];
const notSaved = 'Not saved yet. Kept on this device.';
const notAccepted = 'Not saved. Please choose again.';

/**
 * A mock exam: one question at a time, all questions, the end, and the result. A tap shows at once and is kept in the
 * browser until the server has it. Only the server's time ends a mock. Nothing here says right or wrong before the end.
 */
@Component({
  imports: [AllQuestions, BusyLabel, Grading, Problem, Question, Room, RouterLink, TodayLink],
  providers: [MockClock],
  selector: 'app-exam',
  host: { '(document:visibilitychange)': 'look()', '(window:online)': 'look()' },
  template: `
    <main class="screen" [class.asking]="view() === 'question'" [class.wide]="view() === 'question' && question()?.stimulus">
      @if (result(); as result) {
        <h1 #heading tabindex="-1">You got {{ result.correct }} of {{ result.total }}</h1>
        @for (line of linesOf(result); track line) {
          <p>{{ line }}</p>
        }
        <a class="main" routerLink="/">Back to Today</a>
        <a routerLink="/mistakes">Mistake Notebook</a>
      } @else if (over()) {
        <h1 #heading tabindex="-1">Time is up. Grading your answers…</h1>
        @if (problem(); as failure) {
          <app-problem [failure]="failure" />
          <p>What you answered is kept. The app tries again by itself.</p>
          <button type="button" [attr.aria-disabled]="ending()" (click)="end()">
            <app-busy-label label="Try again" busyLabel="Trying…" [busy]="ending()" />
          </button>
        } @else {
          <app-grading />
        }
      } @else if (view(); as view) {
        <div class="top">
          <app-today-link />
          <h1 #heading tabindex="-1">{{ title() }}</h1>
          <p class="clock"><span class="visually-hidden">Time left: </span>{{ clock.minutes() }} min</p>
        </div>
        <p class="visually-hidden" role="status">{{ said() }}</p>
        <app-room [texts]="[notSaved]" [problems]="[notAccepted]">
          <p [class]="refused() ? 'problem' : 'soft'" role="status">{{ refused() ? notAccepted : waiting() ? notSaved : '' }}</p>
        </app-room>
        @switch (view) {
          @case ('question') {
            @for (item of [question()!]; track item.id) {
              @let flagged = !!entries()[item.id]?.flagged;
              <app-question
                [class.split]="item.stimulus" [question]="item" [changeable]="true"
                [chosen]="entries()[item.id]?.chosen ?? null" (chosenChange)="answer($event)"
              >
                <button type="button" class="quiet flag" [attr.aria-pressed]="flagged" (click)="change({ flagged: !flagged })">
                  <app-room [texts]="['Flag', 'Flagged ⚑']">
                    <span>@if (flagged) {Flagged <span aria-hidden="true">⚑</span>} @else {Flag}</span>
                  </app-room>
                </button>
              </app-question>
            }
            <nav class="steps" aria-label="Questions">
              <button type="button" class="quiet all" (click)="show('all')">All questions</button>
              <button type="button" class="quiet" [attr.aria-disabled]="index() === 0" (click)="go(-1)">Previous</button>
              @if (index() < questions().length - 1) {
                <button type="button" (click)="go(1)">Next</button>
              } @else {
                <button type="button" (click)="show('all')">Check and finish</button>
              }
            </nav>
          }
          @case ('all') {
            <app-all-questions [questions]="questions()" [entries]="entries()" (picked)="show($event)" />
            <button type="button" (click)="show('finish')">Finish the exam</button>
          }
          @case ('finish') {
            <p>{{ blankLine() }} You can't change anything afterwards.</p>
            <button type="button" class="quiet" [attr.aria-disabled]="finishing()" (click)="finishing() || show('all')">Back to the questions</button>
            <button type="button" [attr.aria-disabled]="finishing()" (click)="finish()">
              <app-busy-label label="Finish and see my score" busyLabel="Grading your answers…" [busy]="finishing()" />
            </button>
            @if (finishing()) {
              <app-grading />
            } @else if (problem(); as failure) {
              <app-problem [failure]="failure" />
            }
          }
        }
      } @else if (problem(); as failure) {
        <h1>The mock exam could not load</h1>
        <app-problem [failure]="failure" />
        <button type="button" (click)="open(id())">Try again</button>
      } @else {
        <p role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    main {
      gap: 0.75rem;
      padding-top: max(0.75rem, env(safe-area-inset-top));
    }
    /* The question fills the screen, so that the bar is at the bottom of it and stays there from question to question. */
    .asking {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      min-height: 100svh;
      padding-bottom: 0;
    }
    app-question {
      flex: 1;
    }
    .top h1 {
      font-size: 1rem;
    }
    /* Wide enough for "63 min", so that it moves nothing. */
    .clock {
      min-width: 4rem;
      margin-left: auto;
      text-align: right;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
    }
    .flag {
      justify-self: start;
      align-self: flex-start;
    }
    .steps {
      position: sticky;
      bottom: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding-block: 0.625rem max(0.75rem, env(safe-area-inset-bottom));
      border-top: 1px solid var(--line);
      background: var(--page);
    }
    /* Low, and with very large text "All questions" gets its own row, or the bar would take half of the screen. */
    .steps button {
      flex: 9 1 3.5rem;
      min-height: 48px;
      line-height: 1.25;
      padding: 0.125rem 8px;
    }
    .steps .all {
      flex: 1 1 auto;
    }
    .steps [aria-disabled='true'] {
      opacity: 1;
      color: var(--soft-ink);
      cursor: default;
    }
    @media (min-width: 48rem) {
      .wide {
        width: min(100%, 72rem);
      }
    }
  `,
})
export class Exam {
  /** Both come from the address: /mock/:id?q=<question id | all | finish>. `q` is read only when the mock loads. */
  readonly id = input.required<string>();
  readonly q = input<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly saver = inject(Saver);
  private readonly moments = inject(Moments);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly clock = inject(MockClock);

  protected readonly notSaved = notSaved;
  protected readonly notAccepted = notAccepted;

  protected readonly questions = signal<PublicQuestion[]>([]);
  /** A question id, 'all' or 'finish'. Null before the first load. */
  private readonly place = signal<string | null>(null);
  protected readonly result = signal<MockResult | null>(null);
  /** The answers that came after the end. */
  private readonly late = signal(0);
  /** What the server had at the last load. */
  private readonly saved = signal<Record<string, DraftEntry>>({});
  /** Her changes that may not be in `saved`. */
  private readonly mine = signal<Record<string, DraftChange>>({});
  /** What was kept when the load that is on its way began, and her changes since. Its reply may not know them, although they are saved. */
  private recent: Record<string, DraftChange> = {};
  private loading: Promise<MockState> | null = null;

  /** The last try to save failed, and the next one waits. */
  protected readonly waiting = signal(false);
  protected readonly refused = signal(false);
  /** The time is over, as far as the phone knows. */
  protected readonly over = signal(false);
  protected readonly ending = signal(false);
  protected readonly finishing = signal(false);
  protected readonly problem = signal<Failure | null>(null);
  protected readonly said = signal('');
  private readonly announced = new Set<string>();

  private saving = false;
  private again = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Since when the time counts. Null while the app is hidden. */
  private countsFrom: number | null = null;
  /** Her time on each question in this visit, and before it, in milliseconds. */
  private readonly spent = new Map<string, number>();

  protected readonly entries = computed(() => {
    const all = { ...this.saved() };
    for (const [id, change] of Object.entries(this.mine())) all[id] = merge(all[id], change, new Date(change.at));
    return all;
  });
  protected readonly index = computed(() => this.questions().findIndex(({ id }) => id === this.place()));
  protected readonly question = computed(() => this.questions()[this.index()]);
  protected readonly view = computed(() => {
    const place = this.place();
    if (place === null || this.over() || this.result()) return null;
    return place === 'all' || place === 'finish' ? place : 'question';
  });
  protected readonly title = computed(() => {
    if (this.view() === 'all') return 'All questions';
    return this.view() === 'finish' ? 'Finish now?' : `Question ${this.index() + 1} of ${this.questions().length}`;
  });
  protected readonly blankLine = computed(() => {
    const blank = this.questions().filter(({ id }) => !this.entries()[id]?.chosen).length;
    if (blank === 0) return 'Every question has an answer.';
    return blank === 1 ? '1 question is blank and counts as wrong.' : `${blank} questions are blank and count as wrong.`;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.open(id));
    });
    this.clock.onTick = () => this.tick();
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.timer);
      this.moments.report({ kind: 'left' });
    });
  }

  protected linesOf({ answered, correct, total, xp }: MockResult): string[] {
    const [blank, misses, late] = [total - answered, answered - correct, this.late()];
    return [
      blank > 0 ? `${blank} ${blank === 1 ? 'was' : 'were'} blank.` : '',
      late > 0 ? `${late} ${late === 1 ? "answer arrived after the end, so it doesn't" : "answers arrived after the end, so they don't"} count.` : '',
      xp > 0 ? `+${xp} XP` : '',
      misses === 1 ? 'Your miss is a card now. It explains every option.' : '',
      misses > 1 ? `Your ${misses} misses are cards now. Each one explains every option.` : '',
      'This is not a prediction of your exam score.',
    ].filter(Boolean);
  }

  protected async open(id: string): Promise<void> {
    clearTimeout(this.timer);
    this.place.set(null);
    this.result.set(null);
    this.problem.set(null);
    this.over.set(false);
    this.loading = null;
    this.late.set(0);
    this.saved.set({});
    this.waiting.set(false);
    this.refused.set(false);
    this.mine.set(this.saver.kept(id));
    try {
      const { questions, result } = await this.load();
      if (this.isGone(id) || result) return;
      const q = this.q();
      const known = q === 'all' || q === 'finish' || questions.some((one) => one.id === q);
      this.show(known ? q! : (questions.find((one) => !this.entries()[one.id]?.chosen)?.id ?? 'all'));
      this.tick();
      void this.save();
    } catch (error) {
      if (!this.isGone(id)) this.fail(error);
    }
  }

  /** True if she left, or opened another mock, while a request was on its way. */
  private isGone(id: string): boolean {
    return this.destroyRef.destroyed || id !== this.id();
  }

  /** What the server knows now, and over it what it may not know yet. Calls that come together share one request. */
  private load(): Promise<MockState> {
    return (this.loading ??= this.request(this.id()).finally(() => (this.loading = null)));
  }

  private async request(id: string): Promise<MockState> {
    this.recent = this.saver.kept(id);
    const settled = this.saver.settled(id);
    const state = await this.api.mock(id);
    if (this.isGone(id)) return state;
    if (state.result) {
      this.endWith(state.result);
      return state;
    }
    this.clock.sync(state);
    this.saver.compare(id, state.draft, settled);
    const kept = this.saver.kept(id);
    const mine: Record<string, DraftChange> = { ...kept };
    for (const [question, change] of Object.entries(this.recent)) mine[question] = { ...change, ...kept[question] };
    this.saved.set(state.draft);
    this.mine.set(mine);
    const before = this.index();
    this.questions.set(state.questions);
    // The question on the screen was withdrawn. The next one takes its place.
    if (before >= 0 && this.index() < 0) this.show(state.questions[Math.min(before, state.questions.length - 1)]?.id ?? 'all');
    return state;
  }

  /** The page is visible again, or the connection is back. */
  protected look(): void {
    this.countTime();
    if (document.visibilityState !== 'visible') return;
    if (this.place() === null || this.result()) return;
    if (this.over()) {
      void this.end();
      return;
    }
    const id = this.id();
    void this.save();
    this.load().then(() => this.isGone(id) || this.tick(), (error) => {
      // Her connection may be gone. She goes on, and only a lost sign-in changes the screen.
      if (!this.isGone(id)) this.session.checkAccess(error);
    });
  }

  private tick(): void {
    if (this.place() === null || this.over() || this.result() || this.finishing()) return;
    if (this.clock.left()! <= 0) {
      this.countTime();
      this.over.set(true);
      this.problem.set(null);
      this.focusHeading();
      void this.end();
      return;
    }
    const minutes = this.clock.minutes();
    const text = minutes === 10 ? '10 minutes left' : minutes === 1 ? '1 minute left' : '';
    if (text && !this.announced.has(text)) this.said.set(text);
    this.announced.add(text);
  }

  /** Opens a question or another view at its top, and lets a screen reader say what it is. */
  protected show(place: string): void {
    this.countTime();
    this.place.set(place);
    this.problem.set(null);
    void this.router.navigate([], { queryParams: { q: place }, replaceUrl: true });
    this.focusHeading();
  }

  protected go(step: 1 | -1): void {
    const next = this.questions()[this.index() + step];
    if (next) this.show(next.id);
  }

  protected answer(chosen: number | null): void {
    if (chosen !== null) this.change({ chosen: chosen as DraftChange['chosen'] }); // the place of an option, 1 to 4
  }

  protected change(change: Pick<DraftChange, 'chosen' | 'flagged'>): void {
    const id = this.question()?.id;
    if (!id) return;
    const last = this.entries()[id];
    // Later than the entry in any case, or the server would take it for an old one.
    const at = new Date(Math.max(this.clock.serverTime(), last ? Date.parse(last.at) + 1 : 0)).toISOString();
    const full = { ...change, ms: this.countTime(), at };
    this.mine.update((mine) => ({ ...mine, [id]: { ...mine[id], ...full } }));
    this.recent[id] = { ...this.recent[id], ...full };
    this.saver.keep(this.id(), id, full);
    this.refused.set(false);
    void this.save();
  }

  /** Adds the time since the last call to the question on the screen, and gives her total on it. */
  private countTime(): number {
    const id = this.question()?.id;
    const now = performance.now();
    const since = now - (this.countsFrom ?? now);
    this.countsFrom = document.visibilityState === 'visible' ? now : null;
    if (!id) return 0;
    const total = Math.round(Math.max(this.spent.get(id) ?? 0, this.entries()[id]?.ms ?? 0) + since);
    this.spent.set(id, total);
    return total;
  }

  /** Sends what is kept. If that fails it tries again by itself, and at once after the next tap. */
  private async save(): Promise<void> {
    this.again = true;
    if (this.saving) return;
    clearTimeout(this.timer);
    this.saving = true;
    const id = this.id();
    let failure: Failure | null = null;
    let refused = false; // also if a later request went well
    while (this.again && !this.isGone(id)) {
      this.again = false;
      failure = await this.saver.send(id);
      refused ||= failure?.code === 'invalid';
    }
    this.saving = false;
    if (this.isGone(id) || this.over() || this.result()) return;
    if (refused) void this.showRefused(id);
    if (!failure || failure.code === 'invalid') {
      this.tries = 0;
      this.waiting.set(false);
      return;
    }
    switch (failure.code) {
      case 'session_finished':
        void this.end();
        return;
      case 'unavailable':
        this.timer = setTimeout(() => void this.save(), this.nextDelay());
        this.waiting.set(true);
        return;
      default:
        this.waiting.set(true);
        this.session.checkAccess(failure);
    }
  }

  /** Loads again, or the screen would show what the server doesn't have. */
  private async showRefused(id: string): Promise<void> {
    this.refused.set(true);
    // A load that began before may still count the change as kept.
    await this.loading?.catch(() => {});
    if (!this.isGone(id)) await this.load().catch(() => {});
  }

  private nextDelay(): number {
    return delays[Math.min(this.tries++, delays.length - 1)]!;
  }

  /** Her own end, by the second of two taps. What is kept goes first, and without it nothing ends. */
  protected async finish(): Promise<void> {
    if (this.finishing()) return;
    this.finishing.set(true);
    this.problem.set(null);
    const id = this.id();
    const failure = await this.saver.send(id);
    if (this.isGone(id)) return;
    try {
      if (failure && failure.code !== 'session_finished') throw failure;
      if (failure) void this.end();
      else {
        const result = await this.api.finishMock(id);
        if (!this.isGone(id)) this.endWith(result);
      }
    } catch (error) {
      if (!this.isGone(id)) this.fail(error);
    }
    if (!this.isGone(id)) this.finishing.set(false);
  }

  /**
   * The time is over, or the server says so. Her phone may be wrong, so the server's time decides whether to grade. If
   * something fails, it tries again by itself.
   */
  protected async end(): Promise<void> {
    if (this.ending()) return;
    this.ending.set(true);
    clearTimeout(this.timer);
    const id = this.id();
    try {
      const failure = await this.saver.send(id);
      if (this.isGone(id)) return;
      const { now, deadline, result } = await this.load();
      if (this.isGone(id) || result) return;
      if (Date.parse(now) < Date.parse(deadline)) {
        this.goOn();
        return;
      }
      if (!this.over()) {
        this.over.set(true);
        this.focusHeading();
      }
      // An answer that could still count goes first.
      if (failure?.code === 'unavailable') throw failure;
      const graded = await this.api.finishMock(id);
      if (!this.isGone(id)) this.endWith(graded);
    } catch (error) {
      if (this.isGone(id)) return;
      this.over.set(true);
      this.fail(error);
      if (this.problem()) this.timer = setTimeout(() => void this.end(), this.nextDelay());
    } finally {
      if (!this.isGone(id)) this.ending.set(false);
    }
  }

  /** The phone's clock was wrong: there is time left. */
  private goOn(): void {
    if (!this.over()) return;
    this.over.set(false);
    this.problem.set(null);
    this.countsFrom = document.visibilityState === 'visible' ? performance.now() : null;
    this.focusHeading();
    void this.save();
  }

  /** Two replies can tell the same end. The first one counts. */
  private endWith(result: MockResult): void {
    if (this.result()) return;
    clearTimeout(this.timer);
    this.late.set(this.saver.giveUp(this.id()));
    // Only if it was still open when this screen came, not when she opens an old one again.
    const endsNow = this.place() !== null;
    this.result.set(result);
    if (endsNow) this.moments.report({ kind: 'mockDone' });
    this.focusHeading();
  }

  /** Shows a failure that this screen has no other answer to. */
  private fail(error: unknown): void {
    const failure = this.session.checkAccess(error);
    if (failure?.code === 'not_found') void this.router.navigateByUrl('/', { replaceUrl: true });
    else this.problem.set(failure);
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
