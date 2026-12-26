import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CardArt } from './mistakes/card-art';
import { Session } from './session';
import { SignIn } from './sign-in';
import { SignOutButton } from './sign-out-button';
import { Theme } from './theme';

// Sign-in replaces the page without changing the address, so she returns to the same place.
@Component({
  imports: [CardArt, RouterOutlet, SignIn, SignOutButton],
  selector: 'app-root',
  template: `
    @let state = session.state();
    @switch (state.status) {
      @case ('loading') {
        <main class="screen message">
          <app-card-art class="picture" />
          <p role="status">Getting things ready…</p>
        </main>
      }
      @case ('signed-out') {
        <app-sign-in />
      }
      @case ('not-member') {
        <main class="screen message">
          <app-card-art class="picture" />
          <h1>This app is by invitation only</h1>
          <p>Your account works, but it has not been invited yet. Ask the owner to add you.</p>
          <app-sign-out-button />
        </main>
      }
      @case ('failed') {
        <main class="screen message">
          <app-card-art class="picture" />
          <h1>The app could not load</h1>
          <p>Nothing was lost. Check your connection and try again.</p>
          <button type="button" (click)="session.load()">Try again</button>
          @if (state.requestId) {
            <p class="soft">If it keeps happening, send this code: {{ state.requestId }}</p>
          }
        </main>
      }
      @case ('ready') {
        <router-outlet />
      }
    }
  `,
  styles: `
    .soft {
      overflow-wrap: anywhere;
    }
    app-sign-out-button {
      justify-self: center;
      justify-items: center;
    }
  `,
})
export class App {
  protected readonly session = inject(Session);

  constructor() {
    inject(Theme); // it works on every screen
    void this.session.load();
  }
}
