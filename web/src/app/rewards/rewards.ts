import { inject, Injectable, linkedSignal } from '@angular/core';
import type { Me } from '../../../../shared/api';
import { levelAt } from '../../../../shared/rewards/levels';
import { Api } from '../api';
import { Moments, type Moment } from '../moments';
import { Session } from '../session';

const mayPay = (moment: Moment) =>
  moment.kind === 'correct' ? moment.feedback.xp > 0 : ['lessonDone', 'bossBeaten', 'mockDone'].includes(moment.kind);

/** Her newest XP and streak. It starts with what the app loaded, and starts again for another session. */
@Injectable({ providedIn: 'root' })
export class Rewards {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly moments = inject(Moments);
  private readonly latest = linkedSignal<Me | null>(() => {
    const state = this.session.state();
    return state.status === 'ready' ? state.me : null;
  });
  readonly me = this.latest.asReadonly();

  constructor() {
    this.moments.listen((moment) => {
      if (mayPay(moment)) void this.refresh();
    });
  }

  /** Nothing waits for this. If it fails, the last numbers stay. */
  async refresh(): Promise<void> {
    const session = this.session.state();
    if (session.status !== 'ready') return;
    let me: Me;
    try {
      me = await this.api.me();
    } catch {
      return;
    }
    const before = this.latest();
    // XP never goes down, so a reply with less is older than what she sees.
    if (this.session.state() !== session || !before || me.xp < before.xp) return;
    this.latest.set(me);
    if (levelAt(me.xp).level > levelAt(before.xp).level) this.moments.report({ kind: 'levelUp' });
  }
}
