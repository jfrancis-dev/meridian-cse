import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BusyLabel } from '../busy-label';
import { type LessonInfo, lessons } from '../../../../shared/lessons';
import type { MistakeDetail } from '../../../../shared/mistakes';
import { Api } from '../api';
import { BackLink } from '../back-link';
import type { Failure } from '../failure';
import { Explanation } from '../practice/explanation';
import { Problem } from '../practice/problem';
import { StartPractice } from '../practice/start-practice';
import { Question } from '../question/question';
import { Session } from '../session';
import { CardArt } from './card-art';
import { MissReason } from './miss-reason';
import { MistakeState } from './mistake-state';
import { UnsavedNotes } from './unsaved-notes';

/** One mistake in full, with her reason and note. It shows the saved copy, so it stays when the question is withdrawn. */
@Component({
  imports: [BackLink, BusyLabel, CardArt, Explanation, MissReason, MistakeState, Problem, Question, RouterLink, StartPractice],
  selector: 'app-mistake',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link to="/mistakes" name="Mistake Notebook" [keepQuery]="true" /></div>
      @if (mistake(); as mistake) {
        <h1 #heading tabindex="-1">Your mistake</h1>
        <div class="halves">
          <div>
            <p class="soft">{{ mistake.topic.name }} · {{ mistake.skill.name }}</p>
            <app-mistake-state [mistake]="mistake" />
            <app-question [question]="mistake.question" [result]="mistake.explanation" />
          </div>
          <div>
            <app-explanation [question]="mistake.question" [explanation]="mistake.explanation" />
            @if (lesson(); as lesson) {
              <a [routerLink]="['/lessons', lesson.slug]">Lesson: {{ lesson.title }}</a>
            }
            <app-miss-reason [questionId]="mistake.questionId" [reason]="mistake.reason" />
            <form (submit)="saveNote($event, note)" novalidate>
              <label>
                <span>Your note{{ unsaved() ? ' (not saved yet)' : '' }}</span>
                <textarea
                  #note name="note" rows="3" maxlength="1000" [value]="firstNote()" (input)="typed(note.value)"
                ></textarea>
              </label>
              @if (noteFailure(); as failure) {
                <app-problem [failure]="failure" />
              }
              <button type="submit" class="quiet" [attr.aria-disabled]="saving()">
                <app-busy-label label="Save note" busyLabel="Saving…" [busy]="saving()" />
              </button>
              <p role="status">{{ saved() ? 'Saved' : '' }}</p>
            </form>
            @if (mistake.canRetry) {
              <app-start-practice kind="review" label="Retry" [question]="mistake.questionId" />
            }
          </div>
        </div>
      } @else if (failure(); as failure) {
        <h1>The question could not load</h1>
        <app-problem [failure]="failure" />
        <button type="button" (click)="load(questionId())">Try again</button>
      } @else {
        <app-card-art class="picture" />
        <p class="message" role="status">Getting things ready…</p>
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
      resize: vertical;
    }
    /* "Saved" stands beside "Your note", so it needs no line of its own. */
    form label,
    form [role='status'] {
      grid-area: 1 / 1;
    }
    form [role='status'] {
      place-self: start end;
      pointer-events: none;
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
  private readonly notes = inject(UnsavedNotes);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly mistake = signal<MistakeDetail | null>(null);
  /** The first lesson that teaches the skill of this mistake. */
  protected readonly lesson = computed(() =>
    lessons.find(({ skills }: LessonInfo) => skills.includes(this.mistake()?.skill.id ?? '')),
  );
  protected readonly failure = signal<Failure | null>(null);
  protected readonly noteFailure = signal<Failure | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  /** What the field starts with: the note she typed but did not save, or else the saved one. */
  protected readonly firstNote = signal('');
  /** True while the text in the field differs from the saved note, or may differ. */
  protected readonly unsaved = signal(false);
  /** The note on the server. Null while that is not known, because a change was sent and no reply came. */
  private savedNote: string | null = null;
  /** Set when the mistake loads, so that a note stays with the person it was typed by. */
  private place: string | null = null;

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
    this.noteFailure.set(null);
    this.saving.set(false);
    try {
      const mistake = await this.api.mistake(id);
      if (isGone()) return;
      this.place = this.notes.placeOf(id);
      this.savedNote = mistake.note ?? '';
      this.firstNote.set(this.notes.read(this.place) ?? this.savedNote);
      this.typed(this.firstNote());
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

  /** Keeps the text in the browser until it is saved. The server cuts the spaces around it, so they don't count. */
  protected typed(note: string): void {
    const unsaved = note.trim() !== this.savedNote?.trim();
    this.saved.set(false);
    this.unsaved.set(unsaved);
    if (unsaved) this.notes.keep(this.place, note);
    else this.notes.drop(this.place, this.notes.read(this.place) ?? '');
  }

  /** The text stays in the field, whatever happens. */
  protected async saveNote(event: Event, field: HTMLTextAreaElement): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    const note = field.value;
    const place = this.place;
    const mistake = this.mistake();
    /** True if she left, or opened another mistake, so the reply is no longer about this field. */
    const isGone = () => this.destroyRef.destroyed || mistake !== this.mistake();
    this.saving.set(true);
    this.saved.set(false);
    this.noteFailure.set(null);
    this.savedNote = null;
    try {
      await this.api.changeMistake(this.questionId(), { note });
      this.notes.drop(place, note);
      if (isGone()) return;
      this.savedNote = note;
      if (field.value !== note) return this.typed(field.value); // she typed on in the meantime
      this.unsaved.set(false);
      this.saved.set(true);
    } catch (error) {
      if (!isGone()) this.noteFailure.set(this.session.checkAccess(error));
    } finally {
      if (!isGone()) this.saving.set(false);
    }
  }
}
