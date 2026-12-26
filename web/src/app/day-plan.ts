import { inject, Injectable, linkedSignal, signal } from '@angular/core';
import type { Me } from '../../../shared/api';
import { dailyChoices, needsLesson, nextStep, planSize, type NextLesson, type Step } from '../../../shared/plan';
import type { Today } from '../../../shared/quiz';
import { Api } from './api';
import type { Failure } from './failure';
import { sendUnsent } from './practice/unsent';
import { Session } from './session';
import { TODAY_ENTRY } from './today-entries';

/** How long the plan may wait for a lesson, and a tap for the plan, in milliseconds. Then it goes on without. */
const lessonPatience = 8_000;
const tapPatience = 10_000;
const late = (after: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), after));

export type Minutes = (typeof dailyChoices)[number];

/** Her plan of today: what the server says, and what she does next. Today, its main button and the modules share it. */
@Injectable({ providedIn: 'root' })
export class DayPlan {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly entries = inject(TODAY_ENTRY, { optional: true }) ?? [];
  private readonly newestReply = signal<Today | null>(null);
  private readonly nextPart = signal<Step | null>(null);
  private readonly problem = signal<Failure | null>(null);
  private readonly sent = signal(0);
  /** Null without a reply. `reply` and `step` always change together. */
  readonly reply = this.newestReply.asReadonly();
  readonly step = this.nextPart.asReadonly();
  /** Why there is no plan. */
  readonly failure = this.problem.asReadonly();
  /** How often something was saved that waited in the browser: answers, or what a module keeps. */
  readonly saved = this.sent.asReadonly();

  /**
   * How long she wants to practise each day, as far as the app knows. The newest reply counts, and before one what the
   * session began with. Null if it can't tell, instead of a value that may be wrong.
   */
  readonly minutes = linkedSignal<{ reply: Today | null; me: Me | null }, Minutes | null>({
    source: () => {
      const state = this.session.state();
      return { reply: this.newestReply(), me: state.status === 'ready' ? state.me : null };
    },
    computation: ({ reply, me }, before) => {
      if (reply && reply !== before?.source.reply) return dailyChoices.find((minutes) => planSize(minutes) === reply.plan.size) ?? null;
      if (!before || me !== before.source.me) return dailyChoices.find((minutes) => minutes === me?.dailyMinutes) ?? null;
      return before.value;
    },
  });

  /** Counts the loads, because only the newest one may set anything. */
  private newest = 0;
  /** Counts how often Today opened or closed. */
  private visit = 0;
  private loading = false;
  private waiting: (() => void)[] = [];
  /** What the modules are sending in this visit. Loads that come meanwhile share it, or its end would count for each. */
  private sending: Promise<void> | null = null;

  /** For a Today that has just opened. Answers that could not be saved go out again meanwhile. */
  open(): void {
    this.close();
    this.newestReply.set(null);
    this.nextPart.set(null);
    const visit = this.visit;
    void sendUnsent(this.api).then((saved) => {
      if (saved) this.countAgain(visit);
    });
    void this.load();
  }

  /** For a Today that goes away. A reply that is still on its way changes nothing any more. */
  close(): void {
    this.visit++;
    this.newest++;
    this.loading = false;
    this.waiting = [];
    this.sending = null;
  }

  /** Asks the server again. The old plan stays on the screen until the reply comes. */
  async load(): Promise<void> {
    const mine = ++this.newest;
    this.loading = true;
    this.problem.set(null);
    const sending = this.sendForModules();
    let reply: Today | null = null;
    let step: Step | null = null;
    let error: unknown;
    try {
      const today = await this.api.today();
      let lesson: NextLesson | null = null;
      if (needsLesson(today)) {
        lesson = await this.lessonInTime(sending, mine);
      }
      step = nextStep(today, lesson);
      reply = today;
    } catch (reason) {
      error = reason;
    }
    if (mine !== this.newest) return;
    this.newestReply.set(reply);
    this.nextPart.set(step);
    if (!reply) this.problem.set(this.session.checkAccess(error));
    this.loading = false;
    for (const go of this.waiting.splice(0)) go();
  }

  /** What she does next, once no load is running. Without a plan it loads again first. Null if that fails or takes too long. */
  async next(): Promise<Step | null> {
    if (!this.loading && !this.step()) void this.load();
    if (!this.loading) return this.step();
    return Promise.race([new Promise<Step | null>((go) => this.waiting.push(() => go(this.step()))), late(tapPatience)]);
  }

  /** Something that waited was saved, so there is less to do now. A newer visit finds that out by itself. */
  private countAgain(visit: number): void {
    if (visit !== this.visit) return;
    this.sent.update((count) => count + 1);
    void this.load();
  }

  private sendForModules(): Promise<void> {
    return (this.sending ??= this.sendKept());
  }

  private async sendKept(): Promise<void> {
    const visit = this.visit;
    const saved = await Promise.all(this.entries.map((entry) => entry.sendUnsent?.()));
    if (visit !== this.visit) return;
    this.sending = null;
    if (saved.includes(true)) this.countAgain(visit);
  }

  /** Null if it takes too long. What is on its way then still arrives, and counts with the next load. */
  private lessonInTime(sending: Promise<void>, mine: number): Promise<NextLesson | null> {
    let over = false;
    const find = async () => {
      await sending; // a lesson that she has finished may be on its way
      return over || mine !== this.newest ? null : this.nextLesson();
    };
    return Promise.race([find(), late(lessonPatience).then(() => ((over = true), null))]);
  }

  /** The first lesson that a module offers. If it can't say, the plan has no lesson. */
  private async nextLesson(): Promise<NextLesson | null> {
    try {
      for (const entry of this.entries) {
        const lesson = await entry.next?.();
        if (lesson) return lesson;
      }
    } catch {
      // The rest of the plan works without it.
    }
    return null;
  }
}
