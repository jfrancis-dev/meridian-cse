import { inject, Injectable, signal } from '@angular/core';
import type { Me } from '../../../shared/api';
import { Api } from './api';
import { Auth } from './auth';
import { Failure } from './failure';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'not-member' }
  | { status: 'failed'; requestId: string | null }
  | { status: 'ready'; me: Me };

/** Who is using the app. The whole app shows one screen or another based on this. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly current = signal<SessionState>({ status: 'loading' });
  readonly state = this.current.asReadonly();

  async load(): Promise<void> {
    this.current.set({ status: 'loading' });
    try {
      this.current.set({ status: 'ready', me: await this.api.me() });
    } catch (error) {
      const failure = this.checkAccess(error);
      if (failure) this.current.set({ status: 'failed', requestId: failure.requestId });
    }
  }

  /**
   * If a request failed because she is signed out or not a member, shows that screen and returns null.
   * Any other failure comes back, for the caller to show.
   */
  checkAccess(error: unknown): Failure | null {
    const failure = error instanceof Failure ? error : new Failure('unavailable');
    if (failure.code === 'signed_out') this.current.set({ status: 'signed-out' });
    else if (failure.code === 'not_member') this.current.set({ status: 'not-member' });
    else return failure;
    return null;
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.auth.signIn(email, password);
    await this.load();
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
    this.current.set({ status: 'signed-out' });
  }
}
