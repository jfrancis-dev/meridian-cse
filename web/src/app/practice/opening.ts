import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { NewSession } from '../../../../shared/quiz';
import { Api } from '../api';
import type { Failure } from '../failure';
import { Session } from '../session';

/** Opens a new practice. All start buttons share it, so only one opens at a time. */
@Injectable({ providedIn: 'root' })
export class Opening {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  /** The id of the practice that is opening. A button checks it before it starts one, and releases it when it goes away. */
  readonly id = signal<string | null>(null);

  /**
   * Returns why it didn't work, or null. A button sends the same id for every try, so a try that was saved but not
   * answered opens that practice.
   */
  async start(id: string, wanted: Omit<NewSession, 'id'>): Promise<Failure | null> {
    this.id.set(id);
    try {
      const session = await this.api.startSession({ id, ...wanted });
      // She may have opened something else in the meantime. And there is only one starting test, and one boss of a topic
      // at a time, so the server may return the one she already has.
      const hasOne = wanted.kind === 'diagnostic' || wanted.kind === 'boss';
      if (this.id() === id) await this.router.navigate(['/practice', hasOne ? session.id : id]);
      return null;
    } catch (error) {
      return this.session.checkAccess(error);
    } finally {
      this.release(id);
    }
  }

  release(id: string): void {
    if (this.id() === id) this.id.set(null);
  }
}
