import { NgComponentOutlet } from '@angular/common';
import { afterNextRender, Component, effect, ElementRef, inject, Injector, input, type Type, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Player } from '../practice/player';
import { Problem } from '../practice/problem';
import { BackLink } from '../back-link';
import { LessonFlow } from './lesson-flow';
import { NextStep } from './next-step';
import { kinds, type Step } from './step-kinds';

/** Shows a lesson one step at a time. A refresh returns to the same step. */
@Component({
  imports: [NextStep, NgComponentOutlet, Player, Problem, RouterLink, BackLink],
  providers: [LessonFlow],
  selector: 'app-lesson',
  template: `
    @if (flow.practiceId(); as id) {
      <!-- The player draws the whole screen. -->
      <app-player [id]="id" [q]="q()"><app-back-link /><app-next-step /></app-player>
    } @else {
      <main class="screen" [class.lesson]="!flow.finished()">
        @if (!flow.finished()) {
          <div class="top">
            <app-back-link />
            @if (flow.step()) {
              <h1 #heading tabindex="-1">Step {{ flow.place()! + 1 }} of {{ flow.steps().length }}</h1>
              <div class="bar" aria-hidden="true"><div [style.width.%]="((flow.place()! + 1) / flow.steps().length) * 100"></div></div>
            }
          </div>
        }
        <p class="soft">{{ flow.lesson()?.title }}</p>
        @if (flow.finished()) {
          <h1 #heading tabindex="-1">Lesson finished</h1>
          @for (step of flow.steps(); track $index) {
            @if (step.kind === 'recap') {
              <div class="panel result">
                <h2>Remember</h2>
                <p class="line">{{ step.text }}</p>
              </div>
            }
          }
          <a class="main" routerLink="/">Back to Today</a>
          <a class="tile" routerLink="/lessons">All lessons</a>
        } @else if (flow.step(); as step) {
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
  styles: `
    .lesson {
      gap: 0.75rem;
      padding-top: max(0.75rem, env(safe-area-inset-top));
    }
    h2 {
      margin: 0;
      color: var(--soft-ink);
      font-size: 1rem;
    }
    .top h1 {
      margin: 0;
      font-size: 1rem;
    }
    .bar {
      flex: 1 1 2rem;
      height: 0.5rem;
    }
    .bar div {
      transition: width 300ms ease-out;
    }
    @media (min-width: 48rem) {
      .lesson {
        width: min(100%, 36rem);
      }
      .lesson:has(.halves) {
        width: min(100%, 66rem);
      }
    }
    @media (min-width: 48rem) and (min-height: 45rem) {
      .lesson {
        padding-top: 3rem;
      }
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
