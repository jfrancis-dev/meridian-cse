import { computed, effect, inject, Injectable, linkedSignal, signal, untracked } from '@angular/core';
import type { ChestState } from '../../../../shared/chest';
import type { Today } from '../../../../shared/quiz';
import { Api } from '../api';
import { DayPlan } from '../day-plan';
import { explain, explanations, Failure } from '../failure';
import { Session } from '../session';
import type { RewardState } from '../today-entries';

/** How long the block below may wait for the chest. */
const patience = 2500;

const notLoaded = 'Done for today. Your chest could not load.';
const newDay = 'A new day has started. Your surprise waits in the next chest.';
const notOpened = (why: string) => `Your chest could not open. ${why}`;

/** Her chest: whether the one of today waits, and what was in the newest one. The server decides both. */
@Injectable({ providedIn: 'root' })
export class Chest implements RewardState {
  private readonly api = inject(Api);
  private readonly plan = inject(DayPlan);
  private readonly session = inject(Session);

  /** Null until the first reply, and again for another session. */
  private readonly state = linkedSignal<ChestState | null>(() => {
    this.session.state();
    return null;
  });
  /** What Today shows of it. A chest that comes with a later load waits for the next opening of Today, or it would move the rest. */
  readonly last = linkedSignal<ChestState['last']>(() => {
    this.session.state();
    return null;
  });
  /** A tap is being answered. */
  readonly busy = signal(false);
  /** What her tap has just brought: a new chest, or one that could not load before. Its heading then takes the focus. */
  readonly arrived = signal<'opened' | 'loaded' | null>(null);

  /** Its button is on the screen. If she left Today, a chest that arrives late is only there the next time. */
  watched = false;

  /** Its content is on the screen, or the empty place for it. */
  drawn = false;

  private readonly loadFailure = signal<Failure | null>(null);
  private readonly tapProblem = signal<{ text: string; code?: string | null; newDay?: true } | null>(null);
  /** The plan that Today draws the chest with. */
  private readonly settledFor = signal<Today | null>(null);
  /** Counts the replies that count, because an older one may come late. */
  private newest = 0;

  readonly waiting = computed(() => {
    const reply = this.plan.reply();
    return reply !== null && reply !== this.settledFor();
  });
  readonly offers = computed(() => {
    if (this.plan.step()?.kind !== 'done') return null;
    if (this.state()?.ready) return 'open';
    return this.loadFailure() ? 'load' : null;
  });
  readonly problem = computed(() => {
    const tap = this.tapProblem();
    if (tap || this.offers() !== 'load') return tap;
    return { text: notLoaded, code: this.loadFailure()?.requestId };
  });

  readonly problems = [notLoaded, newDay, ...explanations.map(notOpened)];

  constructor() {
    // With each new plan, because an answer or a new day can change the chest too. Without a plan, Today starts afresh.
    effect(() => {
      const reply = this.plan.reply();
      untracked(() => {
        if (!reply) return this.dismiss();
        void this.load();
        setTimeout(() => {
          if (this.plan.reply() === reply && this.waiting()) this.settleView();
        }, patience);
      });
    });
  }

  /** Opens the chest. A repeat is safe: the server opens one a day and returns it again. */
  async open(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.tapProblem.set(null);
    const before = this.state()?.last?.day;
    try {
      const state = await this.api.openChest();
      this.newest++;
      this.settle(state);
      this.show();
      if (state.last && state.last.day !== before) this.arrive('opened');
      else {
        this.tapProblem.set({ text: newDay, newDay: true });
        void this.plan.load();
      }
    } catch (error) {
      const failure = this.session.checkAccess(error);
      if (failure) this.tapProblem.set({ text: notOpened(explain(failure)), code: failure.requestId });
    } finally {
      this.busy.set(false);
    }
  }

  /** After a failure to load. */
  async tryAgain(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    await this.load();
    this.show();
    this.busy.set(false);
    if (!this.offers() && this.last()) this.arrive('loaded');
  }

  dismiss(): void {
    this.tapProblem.set(null);
  }

  private arrive(how: 'opened' | 'loaded'): void {
    if (this.watched) this.arrived.set(how);
  }

  /** Asks the server. What stands there stays until the reply comes, and also if it fails. */
  private async load(): Promise<void> {
    const mine = ++this.newest;
    try {
      const state = await this.api.chest();
      if (mine !== this.newest) return;
      this.settle(state);
      // A chest that was opened elsewhere, or is gone with the day, can't fail to open any more. And the message about
      // the new day stays until there is a chest again.
      const problem = this.tapProblem();
      if (problem && state.ready === !!problem.newDay) this.dismiss();
    } catch (error) {
      if (mine !== this.newest) return;
      // Today has just asked with the same token, so it already shows if she is signed out.
      this.loadFailure.set(error instanceof Failure ? error : new Failure('unavailable'));
    }
    if (this.waiting()) this.settleView();
  }

  private settle(state: ChestState): void {
    this.state.set(state);
    this.loadFailure.set(null);
  }

  /** Lets Today draw what is known now. What is already drawn, also nothing, changes only by her tap or at the next visit, or it would move the rest. */
  private settleView(): void {
    if (this.drawn) this.settledFor.set(this.plan.reply());
    else this.show();
  }

  /** Only directly after her tap. Otherwise `settleView`. */
  private show(): void {
    this.last.set(this.state()?.last ?? null);
    this.settledFor.set(this.plan.reply());
  }
}
