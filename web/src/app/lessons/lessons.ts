import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { LessonList } from '../../../../shared/lesson-progress';
import { lessons, topicNames, type LessonSlug } from '../../../../shared/lessons';
import { contents } from '../../lessons/contents';
import type { Failure } from '../failure';
import { Problem } from '../practice/problem';
import { Session } from '../session';
import { LessonProgress } from './progress';

/** All lessons, with how far she is in each. The links don't wait for that. */
@Component({
  imports: [Problem, RouterLink],
  selector: 'app-lessons',
  template: `
    <main class="screen">
      <h1 #heading tabindex="-1">Lessons</h1>
      <a routerLink="/">Back to Today</a>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      }
      <ul>
        @for (lesson of lessons; track lesson.slug) {
          <li>
            <a class="panel" [routerLink]="['/lessons', lesson.slug]">
              <span class="title">{{ lesson.title }}</span>
              <span class="soft">{{ topicNames[lesson.topic] }} · {{ lesson.minutes }} minutes</span>
              @if (stateOf(lesson.slug); as state) {
                <span>{{ state }}</span>
              }
            </a>
          </li>
        }
      </ul>
    </main>
  `,
  styles: `
    ul {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: grid;
      justify-self: stretch;
      gap: 0.25rem;
      padding: 1rem;
      border-color: var(--control-line);
      color: var(--ink);
      font-weight: 400;
      overflow-wrap: anywhere;
      text-decoration: none;
    }
    .title {
      font-weight: 650;
      text-decoration: underline;
      text-decoration-color: var(--accent);
      text-underline-offset: 0.2em;
    }
  `,
})
export class Lessons {
  private readonly progress = inject(LessonProgress);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly lessons = lessons;
  protected readonly topicNames = topicNames;
  protected readonly failure = signal<Failure | null>(null);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly saved = signal<LessonList['lessons']>([]);

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus()); // so that a screen reader says where she is
    void this.load();
  }

  protected stateOf(slug: LessonSlug): string | null {
    const saved = this.saved().find((lesson) => lesson.slug === slug);
    if (saved?.completed) return '✓ Done';
    const steps = contents[slug].length;
    return saved ? `Step ${Math.min(saved.step + 1, steps)} of ${steps}` : null;
  }

  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      const saved = await this.progress.load();
      if (!this.destroyRef.destroyed) this.saved.set(saved);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    }
  }
}
