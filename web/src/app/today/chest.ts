import { computed, effect, inject, Injectable, linkedSignal, signal, untracked } from '@angular/core';
import { examEve, mixedNeeded, newRuleFrom, type ChestNeed, type ChestState, type Treat } from '../../../../shared/chest';
import type { Today } from '../../../../shared/quiz';
import { Api } from '../api';
import { DayPlan } from '../day-plan';
import { Failure, nextTries, whatNow } from '../failure';
import { Session } from '../session';
import type { RewardState } from '../today-entries';

/** How long the block below may wait for the chest. */
const patience = 2500;

const notLoaded = 'Done for today. Your chest could not load.';
const newDay = 'A new day has started, with a new chest to earn.';
const notOpened = { chest: 'Your chest could not open.', treat: 'Your treat could not open.' };

/** What earns the chest, in her words. */
function hintFor(need: ChestNeed): string {
  switch (need.kind) {
    case 'plan':
      return "Today's plan opens your chest.";
    case 'reviews':
      return `To open your chest, do your ${need.left === 1 ? 'last due review' : `${need.left} due reviews`} or finish a mock.`;
    case 'mixed':
      return `To open your chest, answer ${need.left < mixedNeeded ? `${need.left} more` : need.left} mixed ${need.left === 1 ? 'question' : 'questions'} or finish a mock.`;
  }
}

const opened = "Today's chest is open.";
/** What earns the chest of the day after `day`, once that of `day` is open. */
function afterOpening(day: string): string {
  const next = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  if (next < newRuleFrom) return `${opened} Tomorrow's plan opens the next one.`;
  if (next < examEve) return `${opened} Due reviews or a mock open the next one.`;
  return next === examEve ? `${opened} The one of tomorrow is free.` : opened;
}

/** What a tap on its button didn't do. */
interface TapProblem {
  about: 'chest' | 'treat' | 'newDay';
  text: string;
  code?: string | null;
}

/** Something that her tap has just brought. Its heading then takes the focus, and `moment` says what there is to celebrate. */
interface Arrival {
  at: 'chest' | 'treats';
  moment: 'planDone' | 'opened' | null;
}

/** Her chest and her treats: what waits for her, and what she has opened. The server decides all of it. */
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
  /** The treats that Today shows, as `last`. */
  readonly treats = linkedSignal<readonly Treat[]>(() => {
    this.session.state();
    return [];
  });
  /** The id of the treat that waits. */
  readonly treat = computed(() => this.state()?.treat ?? null);
  /** A tap is being answered. */
  readonly busy = signal(false);
  readonly arrived = signal<Arrival | null>(null);

  /** How many of its buttons are on the screen. If she left Today, a chest that arrives late is only there the next time. */
  watched = 0;

  /** Its content is on the screen, or the empty place for it. */
  drawn = false;

  private readonly loadFailure = signal<Failure | null>(null);
  private readonly tapProblem = signal<TapProblem | null>(null);
  /** The plan that Today draws the chest with. */
  private readonly settledFor = signal<Today | null>(null);
  /** The plan that `state` belongs to. Its numbers would be wrong beside another one. */
  private readonly knownFor = signal<Today | null>(null);
  /** Counts the replies that count, because an older one may come late. */
  private newest = 0;

  readonly waiting = computed(() => {
    const reply = this.plan.reply();
    return reply !== null && reply !== this.settledFor();
  });
  readonly offers = computed(() => {
    const step = this.plan.step();
    if (!step) return null;
    if (this.state()?.ready) return 'open';
    if (this.treat()) return 'treat';
    return step.kind === 'done' && this.loadFailure() ? 'load' : null;
  });
  /** Undefined while the server has not said it for this plan, and null if the chest needs nothing more. */
  private readonly need = computed(() =>
    this.loadFailure() || this.knownFor() !== this.plan.reply() ? undefined : (this.state()?.need ?? null),
  );
  /** The row of the chest on Today. */
  readonly status = computed(() => {
    const offers = this.offers();
    if (offers === 'open') return { text: 'Your chest is ready.', open: false };
    if (offers === 'treat') return { text: 'A treat waits for you.', open: false };
    const need = this.need();
    if (need) return { text: hintFor(need), open: false };
    const last = this.state()?.last;
    return need === null && last ? { text: afterOpening(last.day), open: true } : { text: 'Your daily chest', open: false };
  });
  /** Its longest texts. */
  readonly statuses = [
    hintFor({ kind: 'reviews', left: 888 }), hintFor({ kind: 'mixed', left: mixedNeeded - 1 }),
    afterOpening('2027-01-01'), afterOpening(newRuleFrom),
  ];
  readonly reviewsCanWait = computed(() => {
    const need = this.need();
    return need !== undefined && need?.kind !== 'reviews';
  });
  readonly problem = computed(() => {
    const tap = this.tapProblem();
    if (tap || this.offers() !== 'load') return tap;
    return { text: notLoaded, code: this.loadFailure()?.requestId };
  });

  readonly longestLabel = 'Open your chest';
  readonly problems = [
    notLoaded, newDay, ...Object.values(notOpened).flatMap((what) => nextTries.map((why) => `${what} ${why}`)),
  ];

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
    const before = this.state()?.last?.day;
    const moment = this.plan.step()?.kind === 'done' ? 'planDone' : 'opened';
    const state = await this.send('chest', () => this.api.openChest());
    if (!state) return;
    if (state.last && state.last.day !== before) this.arrive({ at: 'chest', moment });
    else {
      this.tapProblem.set({ about: 'newDay', text: newDay });
      void this.plan.load();
    }
  }

  /** Opens the treat that waits. A repeat is safe: the server opens this one and no other. */
  async openTreat(): Promise<void> {
    const id = this.treat();
    if (id && (await this.send('treat', () => this.api.openTreat(id)))) this.arrive({ at: 'treats', moment: 'opened' });
  }

  /** Null if it failed, or if another tap is being answered. */
  private async send(about: 'chest' | 'treat', open: () => Promise<ChestState>): Promise<ChestState | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.tapProblem.set(null);
    try {
      const state = await open();
      this.newest++;
      this.settle(state);
      this.show();
      return state;
    } catch (error) {
      const failure = this.session.checkAccess(error);
      if (failure) this.tapProblem.set({ about, text: `${notOpened[about]} ${whatNow(failure)}`, code: failure.requestId });
      return null;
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
    if (!this.offers()) this.arrive({ at: this.last() ? 'chest' : 'treats', moment: null });
  }

  dismiss(): void {
    this.tapProblem.set(null);
  }

  private arrive(arrival: Arrival): void {
    if (this.watched) this.arrived.set(arrival);
  }

  /** Asks the server. What stands there stays until the reply comes, and also if it fails. */
  private async load(): Promise<void> {
    const mine = ++this.newest;
    try {
      const state = await this.api.chest();
      if (mine !== this.newest) return;
      this.settle(state);
      // What was opened elsewhere, or is gone with the day, can't fail to open any more. And the message about the new day
      // stays until there is a chest again.
      const over = { chest: !state.ready, treat: !state.treat, newDay: state.ready };
      const problem = this.tapProblem();
      if (problem && over[problem.about]) this.dismiss();
    } catch (error) {
      if (mine !== this.newest) return;
      // Today has just asked with the same token, so it already shows if she is signed out.
      this.loadFailure.set(error instanceof Failure ? error : new Failure('unavailable'));
    }
    if (this.waiting()) this.settleView();
  }

  private settle(state: ChestState): void {
    this.state.set(state);
    this.knownFor.set(this.plan.reply());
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
    this.treats.set(this.state()?.treats ?? []);
    this.settledFor.set(this.plan.reply());
  }
}
