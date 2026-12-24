import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith, switchMap, timer } from 'rxjs';
import { Session } from './session';
import { SignIn } from './sign-in';
import { SignOutButton } from './sign-out-button';

// Sign-in replaces the page without changing the address, so she returns to the same place.
@Component({
  imports: [RouterOutlet, SignIn, SignOutButton],
  selector: 'app-root',
  host: { '[style.pointer-events]': "arriving() ? 'none' : null" },
  template: `
    @let state = session.state();
    @switch (state.status) {
      @case ('loading') {
        <main class="screen"><p role="status">Getting things ready…</p></main>
      }
      @case ('signed-out') {
        <app-sign-in />
      }
      @case ('not-member') {
        <main class="screen">
          <h1>This app is by invitation only</h1>
          <p>Your account works, but it has not been invited yet. Ask the owner to add you.</p>
          <app-sign-out-button />
        </main>
      }
      @case ('failed') {
        <main class="screen">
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
  `,
})
export class App {
  protected readonly session = inject(Session);

  /**
   * True for a moment after each new screen or question. Taps do nothing then, because the second
   * tap of a double tap would land on whatever has just appeared. The keyboard always works.
   */
  protected readonly arriving = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
      switchMap(() => timer(400).pipe(map(() => false), startWith(true))),
    ),
    { initialValue: false },
  );

  constructor() {
    void this.session.load();
  }
}
