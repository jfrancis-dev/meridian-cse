import { computed, effect, inject, Injectable, linkedSignal, signal, untracked } from '@angular/core';
import type { ChestState } from '../../../../shared/chest';
import type { Today } from '../../../../shared/quiz';
import { Api } from '../api';
import { DayPlan } from '../day-plan';
import { explain, Failure } from '../failure';
import { Session } from '../session';
import type { RewardState } from '../today-entries';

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
  readonly last = computed(() => this.state()?.last ?? null);
  /** A tap is being answered. */
  readonly busy = signal(false);
  /** What her tap has just brought: a new chest, or one that could not load before. Its heading then takes the focus. */
  readonly arrived = signal<'opened' | 'loaded' | null>(null);

  /** Its button is on the screen. If she left Today, a chest that arrives late is only there the next time. */
  watched = false;

  private readonly loadFailure = signal<Failure | null>(null);
  private readonly tapProblem = signal<{ text: string; code?: string | null } | null>(null);
  /** The plan that the newest reply belongs to. */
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
    return { text: 'Done for today. Your chest could not load.', code: this.loadFailure()?.requestId };
  });

  constructor() {
    // With each new plan, because an answer or a new day can change the chest too. Without a plan, Today starts afresh.
    effect(() => {
      const reply = this.plan.reply();
      untracked(() => {
        if (reply) void this.load();
        else this.tapProblem.set(null);
      });
    });
  }

  /** Opens the chest. A repeat is safe: the server opens one a day and returns it again. */
  async open(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.tapProblem.set(null);
    const before = this.last()?.day;
    try {
      const state = await this.api.openChest();
      this.newest++;
      this.settle(state);
      if (state.last && state.last.day !== before) this.arrive('opened');
      else {
        this.tapProblem.set({ text: 'A new day has started. Your surprise waits in the next chest.' });
        void this.plan.load();
      }
    } catch (error) {
      const failure = this.session.checkAccess(error);
      if (failure) this.tapProblem.set({ text: `Your chest could not open. ${explain(failure)}`, code: failure.requestId });
    } finally {
      this.busy.set(false);
    }
  }

  /** After a failure to load. */
  async tryAgain(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    await this.load();
    this.busy.set(false);
    if (!this.offers() && this.last()) this.arrive('loaded');
  }

  private arrive(how: 'opened' | 'loaded'): void {
    if (this.watched) this.arrived.set(how);
  }

  /** Asks the server. What stands there stays until the reply comes, and also if it fails. */
  private async load(): Promise<void> {
    const mine = ++this.newest;
    try {
      const state = await this.api.chest();
      if (mine === this.newest) this.settle(state);
    } catch (error) {
      if (mine !== this.newest) return;
      // Today has just asked with the same token, so it already shows if she is signed out.
      this.loadFailure.set(error instanceof Failure ? error : new Failure('unavailable'));
      this.settledFor.set(this.plan.reply());
    }
  }

  private settle(state: ChestState): void {
    this.state.set(state);
    this.loadFailure.set(null);
    this.settledFor.set(this.plan.reply());
  }
}
