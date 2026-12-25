import { inject, Injectable } from '@angular/core';
import type { LessonList, LessonPlace } from '../../../../shared/lesson-progress';
import { lessons, type LessonSlug } from '../../../../shared/lessons';
import { Api } from '../api';
import { storage } from '../storage';

const keyOf = (slug: LessonSlug) => `lesson:${slug}`;

/** The place that was not saved yet, or null. */
function unsaved(slug: LessonSlug): LessonPlace | null {
  try {
    const place = JSON.parse(storage.get(keyOf(slug)) ?? 'null') as LessonPlace | null;
    const { step, completed } = place ?? {};
    return Number.isInteger(step) && step! >= 0 && step! <= 99 && typeof completed === 'boolean' ? place : null;
  } catch {
    return null;
  }
}

/** Her place in each lesson. It is kept in the browser until the server has it, so a refresh loses nothing. */
@Injectable({ providedIn: 'root' })
export class LessonProgress {
  private readonly api = inject(Api);
  private readonly newest = new Map<LessonSlug, LessonPlace>();
  private last: Promise<void> = Promise.resolve();

  /**
   * Sends one place at a time, so an older one never arrives after a newer one. A place that has
   * a newer one behind it when its turn comes is not sent. Rejects if sending failed.
   */
  save(slug: LessonSlug, place: LessonPlace): Promise<void> {
    const kept = JSON.stringify(place);
    storage.set(keyOf(slug), kept);
    this.newest.set(slug, place);
    const sent = this.last.then(async () => {
      if (this.newest.get(slug) !== place) return;
      await this.api.saveLesson(slug, place);
      if (storage.get(keyOf(slug)) === kept) storage.remove(keyOf(slug));
    });
    this.last = sent.catch(() => {});
    return sent;
  }

  /** What the server knows, after sending what it doesn't know yet. */
  async load(): Promise<LessonList['lessons']> {
    for (const { slug } of lessons) {
      const place = unsaved(slug);
      if (place) await this.save(slug, place);
    }
    return (await this.api.lessons()).lessons;
  }
}
