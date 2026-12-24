import { Component, inject, signal } from '@angular/core';
import { Session } from './session';

@Component({
  selector: 'app-sign-out-button',
  template: `
    <button type="button" class="quiet" [attr.aria-disabled]="busy()" (click)="signOut()">
      Sign out
    </button>
    @if (failed()) {
      <p class="problem" role="alert">Could not sign out. Check your connection and try again.</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
      justify-items: start;
    }
  `,
})
export class SignOutButton {
  private readonly session = inject(Session);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected async signOut(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.session.signOut();
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
