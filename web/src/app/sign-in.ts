import { Component, inject, signal } from '@angular/core';
import { Failure } from './failure';
import { Session } from './session';

@Component({
  selector: 'app-sign-in',
  template: `
    <main class="screen">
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
        <button type="submit" [attr.aria-disabled]="busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>
      <p class="soft">This app is by invitation only.</p>
    </main>
  `,
  styles: `
    form {
      display: grid;
      gap: 0.5rem;
    }
    label {
      font-weight: 600;
    }
    input {
      min-height: 3rem;
      margin-bottom: 0.5rem;
      padding: 0.5rem 0.75rem;
      border: 1px solid var(--line);
      border-radius: 0.75rem;
      background: var(--card);
      color: var(--ink);
      /* At least 16px, or iPhone zooms in when the field gets focus. */
      font: inherit;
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

  protected async submit(event: Event, email: string, password: string): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    if (!email.trim() || !password) {
      this.problem.set('Enter your email and password.');
      return;
    }
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.session.signIn(email.trim(), password);
    } catch (error) {
      this.problem.set(messageFor(error));
    } finally {
      this.busy.set(false);
    }
  }
}

function messageFor(error: unknown): string {
  switch (error instanceof Failure ? error.code : 'unavailable') {
    case 'wrong_login':
      return 'That email and password do not match. Try again.';
    case 'invalid':
      return 'Check that the email address is complete.';
    case 'too_many_tries':
      return 'Too many tries. Wait a minute, then try again.';
    default:
      return 'Could not reach the app. Check your connection and try again.';
  }
}
