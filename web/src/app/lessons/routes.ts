import { Component } from '@angular/core';
import type { Routes } from '@angular/router';

/** Shown if the lesson screens could not be loaded: no connection, or a new release has replaced the files. */
@Component({
  selector: 'app-lessons-not-loaded',
  template: `
    <main class="screen">
      <h1>The lessons could not load</h1>
      <p role="alert">Check your connection and try again.</p>
      <button type="button" (click)="reload()">Try again</button>
    </main>
  `,
})
class LessonsNotLoaded {
  /** Only a new page asks for the files again, because the browser remembers a failed import. */
  protected reload(): void {
    location.reload();
  }
}

/** The line of the lessons in `app.routes.ts`. */
export const lessonScreens: Routes = [
  {
    path: 'lessons',
    loadChildren: () =>
      import('./screens').then((m) => m.screens).catch((): Routes => [{ path: '**', component: LessonsNotLoaded }]),
  },
];
