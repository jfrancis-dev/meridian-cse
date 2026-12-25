import { NgComponentOutlet } from '@angular/common';
import { afterNextRender, Component, effect, ElementRef, inject, Injector, input, type Type, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Player } from '../practice/player';
import { Problem } from '../practice/problem';
import { TodayLink } from '../today-link';
import { LessonFlow } from './lesson-flow';
import { NextStep } from './next-step';
import { kinds, type Step } from './step-kinds';

/** Shows a lesson one step at a time. A refresh returns to the same step. */
@Component({
  imports: [NextStep, NgComponentOutlet, Player, Problem, RouterLink, TodayLink],
  providers: [LessonFlow],
  selector: 'app-lesson',
  template: `
    @if (flow.practiceId(); as id) {
      <!-- The player draws the whole screen. -->
      <app-player [id]="id" [q]="q()"><app-today-link /><app-next-step /></app-player>
    } @else {
      <main class="screen">
        <div class="top">
          @if (!flow.finished()) {
            <app-today-link />
          }
          <p class="soft">{{ flow.lesson()?.title }}</p>
        </div>
        @if (flow.finished()) {
          <h1 #heading tabindex="-1">Lesson finished</h1>
          <a routerLink="/">Back to Today</a>
          <a routerLink="/lessons">All lessons</a>
        } @else if (flow.step(); as step) {
          <h1 #heading tabindex="-1">Step {{ flow.place()! + 1 }} of {{ flow.steps().length }}</h1>
          @if (step.kind === 'practice') {
            @if (flow.failure(); as failure) {
              <app-problem [failure]="failure" />
              <button type="button" (click)="flow.openPractice()">Try again</button>
            } @else {
              <p role="status">Getting things ready…</p>
            }
          } @else {
            <!-- Each step is a new element, or a double tap on "Continue" would skip one. -->
            @for (place of [flow.place()]; track place) {
              <ng-container *ngComponentOutlet="kinds[step.kind]; inputs: { step }" />
            }
          }
        } @else if (flow.failure(); as failure) {
          <h1>The lesson could not load</h1>
          <app-problem [failure]="failure" />
          <button type="button" (click)="flow.open(slug())">Try again</button>
          <a routerLink="/lessons">All lessons</a>
        } @else {
          <p role="status">Getting things ready…</p>
        }
      </main>
    }
  `,
})
export class Lesson {
  /** Both come from the address: /lessons/:slug?q=<question id>. Only a practice step uses `q`. */
  readonly slug = input.required<string>();
  readonly q = input<string>();

  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly flow = inject(LessonFlow);
  protected readonly kinds: Record<Exclude<Step['kind'], 'practice'>, Type<unknown>> = kinds;

  constructor() {
    effect(() => {
      const slug = this.slug();
      untracked(() => void this.flow.open(slug));
    });
    // Each step starts at its top, and a screen reader says its number.
    effect(() => {
      const [place, finished] = [this.flow.place(), this.flow.finished()]; // reads both, so that it runs for both
      if (place === null && !finished) return;
      afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
    });
  }
}
