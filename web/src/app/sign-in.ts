import { Component, inject, signal } from '@angular/core';
import type { ErrorCode } from '../../../shared/api';
import { BusyLabel } from './busy-label';
import { explain, Failure } from './failure';
import { CardArt } from './mistakes/card-art';
import { Session } from './session';

@Component({
  imports: [BusyLabel, CardArt],
  selector: 'app-sign-in',
  template: `
    <main class="screen message">
      <app-card-art class="picture" />
      <h1>Sign in to CSE Coach</h1>
      <form (submit)="submit($event, email.value, password.value)" novalidate>
        <label for="email">Email</label>
        <input
          #email
          id="email"
          name="email"
          type="email"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
        />
        <label for="password">Password</label>
        <input
          #password
          id="password"
          name="password"
          type="password"
          autocomplete="current-password"
        />
        @if (problem(); as text) {
          <p class="problem" role="alert">{{ text }}</p>
        }
        @if (requestId(); as id) {
          <p class="soft code">If it keeps happening, send this code: {{ id }}</p>
        }
        <button type="submit" [attr.aria-disabled]="busy()">
          <app-busy-label label="Sign in" busyLabel="Signing in…" [busy]="busy()" />
        </button>
      </form>
      <p class="soft">This app is by invitation only.</p>
    </main>
  `,
  styles: `
    form {
      display: grid;
      text-align: start;
      gap: 0.5rem;
    }
    label {
      font-weight: 600;
    }
    input {
      width: 100%; /* its own width would be wider than a small screen with very large text */
      min-width: 0;
      margin-bottom: 0.5rem;
    }
    .code {
      overflow-wrap: anywhere;
    }
    button {
      margin-top: 0.5rem;
    }
  `,
})
export class SignIn {
  private readonly session = inject(Session);
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly requestId = signal<string | null>(null);

  protected async submit(event: Event, email: string, password: string): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    this.requestId.set(null);
    if (!email.trim() || !password) {
      this.problem.set('Enter your email and password.');
      return;
    }
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.session.signIn(email.trim(), password);
    } catch (error) {
      const failure = error instanceof Failure ? error : new Failure('unavailable');
      const known = messages[failure.code];
      this.problem.set(known ?? explain(failure));
      if (!known) this.requestId.set(failure.requestId);
    } finally {
      this.busy.set(false);
    }
  }
}

/** What she can put right herself. Any other code is a fault in the app, shown with its request id. */
const messages: Partial<Record<ErrorCode, string>> = {
  wrong_login: 'That email and password do not match. Try again.',
  invalid: 'Check that the email address is complete.',
  too_many_tries: 'Too many tries. Wait a minute, then try again.',
};
