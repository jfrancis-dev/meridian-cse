import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { lessons, type LessonSlug } from '../../../../shared/lessons';
import { contents } from '../../lessons/contents';
import { Api } from '../api';
import { Auth } from '../auth';
import { Failure } from '../failure';
import { Moments } from '../moments';
import { Session } from '../session';
import { LessonProgress } from './progress';
import type { Step } from './step-kinds';
import { storage } from '../storage';

/** One run through a lesson. The lesson screen provides it, so it ends when she leaves. */
@Injectable()
export class LessonFlow {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly progress = inject(LessonProgress);
  private readonly session = inject(Session);
  private readonly moments = inject(Moments);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly slug = signal<LessonSlug | null>(null);
  readonly lesson = computed(() => lessons.find(({ slug }) => slug === this.slug()));
  readonly steps = computed((): readonly Step[] => {
    const slug = this.slug();
    return slug ? contents[slug] : [];
  });
  /** From 0. Null until her place is known. */
  readonly place = signal<number | null>(null);
  readonly step = computed(() => this.steps()[this.place() ?? -1]);
  readonly isLast = computed(() => this.place() === this.steps().length - 1);
  readonly saving = signal(false);
  readonly finished = signal(false);
  /** Why the lesson or its questions could not load, or why the end could not be saved. */
  readonly failure = signal<Failure | null>(null);
  /** The practice of this step, once it is ready. */
  readonly practiceId = signal<string | null>(null);

  async open(wanted: string): Promise<void> {
    const slug = lessons.find((lesson) => lesson.slug === wanted)?.slug ?? null;
    this.slug.set(slug);
    this.place.set(null);
    this.finished.set(false);
    this.saving.set(false);
    this.failure.set(null);
    if (!slug) return void this.router.navigateByUrl('/lessons', { replaceUrl: true });
    try {
      const saved = (await this.progress.load()).find((lesson) => lesson.slug === slug)?.step ?? 0;
      if (!this.isGone(slug)) this.show(Math.min(saved, this.steps().length - 1));
    } catch (error) {
      this.fail(error, this.isGone(slug));
    }
  }

  /** Goes on from the step at `from`. A second tap on the same button comes from a step that is over. */
  next(from: number | null): void {
    const slug = this.slug();
    if (!slug || from === null || from !== this.place() || this.saving() || this.finished()) return;
    if (this.isLast()) return void this.finish(slug);
    if (this.step()?.kind === 'practice') {
      this.forgetPractice(slug, from);
      void this.router.navigate([], { replaceUrl: true }); // drops ?q= of this practice
    }
    this.show(from + 1);
    // Without a connection she goes on. The place stays in the browser, and goes out later.
    this.progress.save(slug, { step: from + 1, completed: false }).catch((error) => this.session.checkAccess(error));
  }

  private show(place: number): void {
    this.failure.set(null);
    this.practiceId.set(null);
    this.place.set(place);
    void this.openPractice();
  }

  private async finish(slug: LessonSlug): Promise<void> {
    this.failure.set(null);
    this.saving.set(true);
    try {
      await this.progress.save(slug, { step: 0, completed: true });
      if (this.isGone(slug)) return;
      this.finished.set(true);
      this.moments.report({ kind: 'lessonDone' });
    } catch (error) {
      this.fail(error, this.isGone(slug));
    }
    if (!this.isGone(slug)) this.saving.set(false);
  }

  /**
   * Gets the questions of a practice step. The id of the practice is kept until she goes on, so a
   * refresh opens the same questions. With too few questions in the bank, the step is skipped.
   */
  async openPractice(): Promise<void> {
    const [slug, place, step] = [this.slug(), this.place(), this.step()];
    if (!slug || place === null || step?.kind !== 'practice') return;
    const isOver = () => this.isGone(slug) || this.place() !== place;
    const key = this.practiceKey(slug, place);
    const { skill, count } = step;
    this.failure.set(null);
    try {
      const kept = key && storage.get(key);
      const id = kept ?? crypto.randomUUID();
      if (!kept) {
        const { topics } = await this.api.topics();
        if (isOver()) return;
        const live = topics.flatMap(({ skills }) => skills).find((s) => s.id === skill)?.live ?? 0;
        if (live < count) return this.next(place);
        if (key) storage.set(key, id);
      }
      try {
        await this.api.startSession({ id, kind: 'practice', skill, count });
      } catch (error) {
        if (!(error instanceof Failure) || error.code !== 'not_found' || isOver()) throw error;
        this.forgetPractice(slug, place);
        return kept ? await this.openPractice() : this.next(place); // not hers, or no questions left
      }
      if (!isOver()) this.practiceId.set(id);
    } catch (error) {
      this.fail(error, isOver());
    }
  }

  /** True if she left, or opened another lesson, while a request was on its way. */
  private isGone(slug: LessonSlug): boolean {
    return this.destroyRef.destroyed || slug !== this.slug();
  }

  /** A practice belongs to one person. Null if it is not known who is signed in: then its id is not kept. */
  private practiceKey(slug: LessonSlug, place: number): string | null {
    const person = this.auth.person();
    return person && `lesson-practice:${person}:${slug}:${place}`;
  }

  private forgetPractice(slug: LessonSlug, place: number): void {
    const key = this.practiceKey(slug, place);
    if (key) storage.remove(key);
  }

  private fail(error: unknown, isOver: boolean): void {
    const failure = this.session.checkAccess(error);
    if (!isOver) this.failure.set(failure);
  }
}
