import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, signal,
  untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { QuizSession } from '../../../../shared/quiz';
import { Api } from '../api';
import type { Failure } from '../failure';
import { Question } from '../question/question';
import { Session } from '../session';
import { Problem } from './problem';

/** Shows a session one question at a time. The place is in the address, so a refresh keeps it. */
@Component({
  imports: [Problem, Question, RouterLink],
  selector: 'app-player',
  template: `
    <main class="screen">
      @if (failure(); as failure) {
        <h1>The practice could not load</h1>
        <app-problem [failure]="failure" />
        <button type="button" (click)="load(id())">Try again</button>
      } @else if (question(); as current) {
        <h1 #heading tabindex="-1">Question {{ index() + 1 }} of {{ questions().length }}</h1>
        <p class="soft">Answers are not checked yet.</p>
        @for (item of [current]; track item.id) {
          <app-question [question]="item" [(chosen)]="chosen" />
        }
        @if (chosen() !== null) {
          @if (index() + 1 < questions().length) {
            <button type="button" (click)="next()">Next question</button>
          } @else {
            <a routerLink="/">Back to Today</a>
          }
        }
      } @else if (quiz()) {
        <h1>Nothing left to practise here</h1>
        <a routerLink="/">Back to Today</a>
      } @else {
        <p role="status">Getting things ready…</p>
      }
    </main>
  `,
})
export class Player {
  /** Both come from the address: /practice/:id?q=3 */
  readonly id = input.required<string>();
  readonly q = input<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected readonly quiz = signal<QuizSession | null>(null);
  protected readonly failure = signal<Failure | null>(null);
  protected readonly questions = computed(() => this.quiz()?.questions ?? []);
  protected readonly index = computed(() => {
    const wanted = Math.trunc(Number(this.q())) || 1; // missing, or not a number
    return Math.min(Math.max(wanted, 1), this.questions().length) - 1;
  });
  protected readonly question = computed(() => this.questions()[this.index()]);
  /** Goes back to null with each new question. */
  protected readonly chosen = linkedSignal<string | undefined, number | null>({
    source: () => this.question()?.id,
    computation: () => null,
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id: string): Promise<void> {
    this.quiz.set(null);
    this.failure.set(null);
    try {
      const quiz = await this.api.session(id);
      if (this.isGone(id)) return;
      this.quiz.set(quiz);
      this.focusHeading();
    } catch (error) {
      if (this.isGone(id)) return;
      const failure = this.session.checkAccess(error);
      if (failure?.code === 'not_found') await this.router.navigateByUrl('/', { replaceUrl: true });
      else this.failure.set(failure);
    }
  }

  /** True if she left, or opened another practice, while this one was loading. */
  private isGone(id: string): boolean {
    return this.destroyRef.destroyed || id !== this.id();
  }

  protected async next(): Promise<void> {
    if (this.chosen() === null) return; // a second tap, after the next question has come
    await this.router.navigate([], { queryParams: { q: this.index() + 2 }, replaceUrl: true });
    this.focusHeading();
  }

  /** Also scrolls back up, and lets a screen reader say the new number. */
  private focusHeading(): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
}
