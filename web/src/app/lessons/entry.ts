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
        sendUnsent: () => progress.sendUnsent(),
        next: async () => {
          // The server doesn't count that lesson yet, so another one could be the second of the day.
          if (progress.keepsAnEnd()) return null;
          const places = new Map((await progress.places()).map((place) => [place.slug, place]));
          const lesson = lessons.find(({ slug }) => !places.get(slug)?.completed);
          if (!lesson) return null;
          const { slug, title, minutes } = lesson;
          return { label: `Lesson: ${title}`, link: `/lessons/${slug}`, minutes, started: (places.get(slug)?.step ?? 0) > 0 };
        },
      };
    },
  },
];
