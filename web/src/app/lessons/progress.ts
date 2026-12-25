import { inject, Injectable } from '@angular/core';
import type { LessonList, LessonPlace } from '../../../../shared/lesson-progress';
import { lessons, type LessonSlug } from '../../../../shared/lessons';
import { Api } from '../api';
import { Auth } from '../auth';
import { storage } from '../storage';

/** The place that was not saved yet, or null. */
function unsaved(key: string): LessonPlace | null {
  try {
    const place = JSON.parse(storage.get(key) ?? 'null') as LessonPlace | null;
    const { step, completed } = place ?? {};
    return Number.isInteger(step) && step! >= 0 && step! <= 99 && typeof completed === 'boolean' ? place : null;
  } catch {
    return null;
  }
}

/**
 * Her place in each lesson. It is kept in the browser until the server has it, so a refresh loses nothing.
 * It belongs to one person, so it is never sent for the next one on this browser.
 */
@Injectable({ providedIn: 'root' })
export class LessonProgress {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly newest = new Map<LessonSlug, LessonPlace>();
  private last: Promise<void> = Promise.resolve();

  /**
   * Sends one place at a time, so an older one never arrives after a newer one. A place that has
   * a newer one behind it when its turn comes is not sent. Rejects if sending failed.
   */
  save(slug: LessonSlug, place: LessonPlace): Promise<void> {
    const kept = JSON.stringify(place);
    const key = this.keyOf(slug);
    if (key) storage.set(key, kept);
    this.newest.set(slug, place);
    const sent = this.last.then(async () => {
      if (this.newest.get(slug) !== place) return;
      await this.api.saveLesson(slug, place);
      if (key && storage.get(key) === kept) storage.remove(key);
    });
    this.last = sent.catch(() => {});
    return sent;
  }

  /**
   * Sends every place that is still kept. What fails stays for the next time. True if one was saved,
   * also by another call: that one doesn't know who asks now.
   */
  async sendUnsent(): Promise<boolean> {
    let saved = false;
    for (const { slug } of lessons.filter(({ slug }) => this.kept(slug))) {
      await this.last; // it may be on its way already, from another screen
      const place = this.kept(slug);
      if (place) await this.save(slug, place).catch(() => {});
      saved ||= !this.kept(slug);
    }
    return saved;
  }

  /** True if the server doesn't know yet that she finished a lesson. */
  keepsAnEnd(): boolean {
    return lessons.some(({ slug }) => this.kept(slug)?.completed);
  }

  /** What the server knows, and over it what is still kept. It sends nothing, for one who has just tried that. */
  async places(): Promise<LessonList['lessons']> {
    const known = new Map((await this.api.lessons()).lessons.map((place) => [place.slug, place]));
    for (const { slug } of lessons) {
      const place = this.kept(slug);
      if (place) known.set(slug, { slug, step: place.step, completed: place.completed || !!known.get(slug)?.completed });
    }
    return [...known.values()];
  }

  /** What the server knows, after sending what it doesn't know yet. */
  async load(): Promise<LessonList['lessons']> {
    for (const { slug } of lessons) {
      const place = this.kept(slug);
      if (place) await this.save(slug, place);
    }
    return (await this.api.lessons()).lessons;
  }

  private kept(slug: LessonSlug): LessonPlace | null {
    const key = this.keyOf(slug);
    return key ? unsaved(key) : null;
  }

  /** Null if it is not known who is signed in: then nothing is kept. */
  private keyOf(slug: LessonSlug): string | null {
    const person = this.auth.person();
    return person && `lesson:${person}:${slug}`;
  }
}
