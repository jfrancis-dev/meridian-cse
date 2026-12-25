import { Injectable } from '@angular/core';
import { failureFrom, read, send } from './failure';

/**
 * Signs in through the app's own domain. The browser keeps the long sign-in in an HttpOnly cookie
 * that this code cannot read. The 15-minute token stays in memory and is never stored.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private token: string | null = null;
  private goodUntil = 0;
  /** The user id that this page was loaded for. It stays when the token ends. */
  private loadedFor: string | null = null;
  private pending: Promise<string | null> | null = null;

  /** A token that still has time left, or null when nobody is signed in. */
  getToken(): Promise<string | null> {
    if (this.token && Date.now() < this.goodUntil) return Promise.resolve(this.token);
    // Calls that arrive together share one refresh.
    return (this.pending ??= this.refresh().finally(() => (this.pending = null)));
  }

  /** The user id of who is signed in, to tell people on the same browser apart. The API alone decides who may do what. */
  person(): string | null {
    return this.loadedFor;
  }

  /** The API refused this token, so the next getToken() must fetch a new one. */
  forgetToken(): void {
    this.token = null;
  }

  async signIn(email: string, password: string): Promise<void> {
    const response = await send('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) throw await failureFrom(response);
    this.forgetToken();
  }

  async signOut(): Promise<void> {
    const response = await send('/api/auth/sign-out', { method: 'POST' });
    if (!response.ok) throw await failureFrom(response);
    this.forgetToken();
  }

  /** Loads the whole app again, so that nothing in memory passes from one person to the next. */
  startAgain(): void {
    location.reload();
  }

  private async refresh(): Promise<string | null> {
    const response = await send('/api/auth/get-session');
    if (!response.ok) throw await failureFrom(response);
    const { token } = await read<{ token: string | null }>(response);
    const person = personOf(token);
    if (person && this.loadedFor && person !== this.loadedFor) {
      // Somebody else signed in, perhaps in another tab. Every request waits for a token, so none is sent in their name.
      this.startAgain();
      return new Promise(() => {});
    }
    this.loadedFor = person ?? this.loadedFor;
    this.token = token;
    // Renew after 10 of the 15 minutes. Counting from now means a wrong phone clock does no harm.
    this.goodUntil = Date.now() + 10 * 60_000;
    return this.token;
  }
}

/** The user id in a token, or null for no token or one without an id. */
function personOf(token: string | null): string | null {
  try {
    const payload = token!.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
    return (JSON.parse(atob(payload)) as { sub?: string }).sub ?? null;
  } catch {
    return null;
  }
}
