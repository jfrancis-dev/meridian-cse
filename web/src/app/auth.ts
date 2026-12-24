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
  private pending: Promise<string | null> | null = null;

  /** A token that still has time left, or null when nobody is signed in. */
  getToken(): Promise<string | null> {
    if (this.token && Date.now() < this.goodUntil) return Promise.resolve(this.token);
    // Calls that arrive together share one refresh.
    return (this.pending ??= this.refresh().finally(() => (this.pending = null)));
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

  private async refresh(): Promise<string | null> {
    const response = await send('/api/auth/get-session');
    if (!response.ok) throw await failureFrom(response);
    this.token = (await read<{ token: string | null }>(response)).token;
    // Renew after 10 of the 15 minutes. Counting from now means a wrong phone clock does no harm.
    this.goodUntil = Date.now() + 10 * 60_000;
    return this.token;
  }
}
