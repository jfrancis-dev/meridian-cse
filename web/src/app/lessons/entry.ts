import { Component, inject, type Provider } from '@angular/core';
import { RouterLink } from '@angular/router';
import { lessons } from '../../../../shared/lessons';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';
import { LessonProgress } from './progress';

@Component({
  imports: [RouterLink],
  selector: 'app-lessons-entry',
  template: `<a class="tile" routerLink="/lessons">Lessons</a>`,
  styles: `
    :host {
      display: contents;
    }
  `,
})
class LessonsEntry {}

/**
 * The line of the lessons in `app.config.ts`. It loads at the start, so nothing here may import
 * `screens.ts`, `steps/` or `contents.ts`.
 */
export const lessonEntry: Provider[] = [
  {
    provide: TODAY_ENTRY,
    multi: true,
    useFactory: (): TodayEntry => {
      const progress = inject(LessonProgress);
      return {
        component: LessonsEntry,
        next: async () => {
          const done = (await progress.load()).filter((lesson) => lesson.completed).map((lesson) => lesson.slug);
          const lesson = lessons.find(({ slug }) => !done.includes(slug));
          return lesson ? { label: `Lesson: ${lesson.title}`, link: `/lessons/${lesson.slug}` } : null;
        },
      };
    },
  },
];
