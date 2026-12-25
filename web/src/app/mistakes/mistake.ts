import {
  afterNextRender, Component, DestroyRef, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MistakeDetail } from '../../../../shared/mistakes';
import { Api } from '../api';
import type { Failure } from '../failure';
import { Explanation } from '../practice/explanation';
import { Problem } from '../practice/problem';
import { StartPractice } from '../practice/start-practice';
import { Question } from '../question/question';
import { Session } from '../session';
import { MissReason } from './miss-reason';
import { MistakeState } from './mistake-state';

/** One mistake in full, with her reason and note. It shows the saved copy, so it stays when the question is withdrawn. */
@Component({
  imports: [Explanation, MissReason, MistakeState, Problem, Question, RouterLink, StartPractice],
  selector: 'app-mistake',
  template: `
    <main class="screen">
      @if (mistake(); as mistake) {
        <h1 #heading tabindex="-1">Your mistake</h1>
        <a routerLink="/mistakes" queryParamsHandling="preserve">Back to Mistake Notebook</a>
        <p class="soft">{{ mistake.topic.name }} · {{ mistake.skill.name }}</p>
        <app-mistake-state [mistake]="mistake" />
        <app-question [question]="mistake.question" [result]="mistake.explanation" />
        <app-explanation [question]="mistake.question" [explanation]="mistake.explanation" />
        <app-miss-reason [questionId]="mistake.questionId" [reason]="mistake.reason" />
        <form (submit)="saveNote($event, note)" novalidate>
          <label>
            Your note
            <textarea
              #note name="note" rows="3" maxlength="1000" [value]="mistake.note ?? ''" (input)="saved.set(false)"
            ></textarea>
          </label>
          @if (noteFailure(); as failure) {
            <app-problem [failure]="failure" />
          }
          <button type="submit" class="quiet" [attr.aria-disabled]="saving()">
            {{ saving() ? 'Saving…' : 'Save note' }}
          </button>
          <p role="status">{{ saved() ? 'Saved' : '' }}</p>
        </form>
        @if (mistake.canRetry) {
          <app-start-practice kind="review" label="Retry" [question]="mistake.questionId" />
        }
      } @else if (failure(); as failure) {
        <h1>The question could not load</h1>
        <a routerLink="/mistakes" queryParamsHandling="preserve">Back to Mistake Notebook</a>
        <app-problem [failure]="failure" />
        <button type="button" (click)="load(questionId())">Try again</button>
      } @else {
        <p role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    form,
    label {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
    }
    label {
      font-weight: 650;
    }
    textarea {
      padding: 0.5rem 0.75rem;
      border: 1px solid var(--line);
      border-radius: 0.75rem;
      background: var(--card);
      color: var(--ink);
      /* At least 16px, or iPhone zooms in when the field gets focus. */
      font: inherit;
      font-weight: 400;
      resize: vertical;
    }
    /* Keeps its line while it is empty, so that "Retry" does not move. */
    form [role='status'] {
      min-height: 1.5em;
    }
    /* "Saving…" already says that it is busy, so the text stays easy to read. */
    button[aria-disabled='true'] {
      opacity: 1;
    }
  `,
})
export class Mistake {
  /** From the address: /mistakes/:questionId */
  readonly questionId = input.required<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly mistake = signal<MistakeDetail | null>(null);
  protected readonly failure = signal<Failure | null>(null);
  protected readonly noteFailure = signal<Failure | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);

  constructor() {
    effect(() => {
      const id = this.questionId();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id: string): Promise<void> {
    const isGone = () => this.destroyRef.destroyed || id !== this.questionId();
    this.mistake.set(null);
    this.failure.set(null);
    try {
      const mistake = await this.api.mistake(id);
      if (isGone()) return;
      this.mistake.set(mistake);
      // Opens at its top, and a screen reader says where she is.
      afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
    } catch (error) {
      if (isGone()) return;
      const failure = this.session.checkAccess(error);
      if (failure?.code === 'not_found') await this.router.navigateByUrl('/', { replaceUrl: true });
      else this.failure.set(failure);
    }
  }

  /** The text stays in the field, whatever happens. */
  protected async saveNote(event: Event, field: HTMLTextAreaElement): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    const note = field.value;
    this.saving.set(true);
    this.saved.set(false);
    this.noteFailure.set(null);
    try {
      await this.api.changeMistake(this.questionId(), { note });
      this.saved.set(field.value === note); // she may have typed on in the meantime
    } catch (error) {
      if (!this.destroyRef.destroyed) this.noteFailure.set(this.session.checkAccess(error));
    } finally {
      this.saving.set(false);
    }
  }
}
