import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { LessonList } from '../../../../shared/lesson-progress';
import { lessons, topicNames, type LessonSlug } from '../../../../shared/lessons';
import { contents } from '../../lessons/contents';
import { BackLink } from '../back-link';
import type { Failure } from '../failure';
import { Problem } from '../practice/problem';
import { Session } from '../session';
import { LessonProgress } from './progress';

/** All lessons, with how far she is in each. The links don't wait for that. */
@Component({
  imports: [BackLink, Problem, RouterLink],
  selector: 'app-lessons',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link /></div>
      <h1 #heading tabindex="-1">Lessons</h1>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      }
      <ul class="cards">
        @for (lesson of lessons; track lesson.slug) {
          <li>
            <a [routerLink]="['/lessons', lesson.slug]">
              <span class="title">{{ lesson.title }}</span>
              <span class="soft">{{ topicNames[lesson.topic] }}</span>
              <span class="last">
                <span class="soft">{{ lesson.minutes }} minutes</span>
                <span class="room" data-longest="Step 8 of 8">
                  @if (stateOf(lesson.slug); as state) {
                    <span>{{ state }}</span>
                  }
                </span>
              </span>
            </a>
          </li>
        }
      </ul>
    </main>
  `,
  styles: `
    li a {
      grid-template-rows: auto 1fr; /* the last line stands at the bottom, also beside a longer card */
      gap: 0.25rem;
      padding-right: 1.25rem;
    }
    .title {
      padding-right: 1.25rem; /* the arrow */
      font-weight: 650;
    }
    /* It has room for her progress before that arrives, so no card grows. */
    .last {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 1rem;
      margin-top: 0.25rem;
      white-space: nowrap;
    }
    .last .room {
      font-weight: 600;
      text-align: end;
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
