import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, untracked, viewChild } from '@angular/core';
import { newRuleFrom, type SurpriseKind } from '../../../../shared/chest';
import { Moments } from '../moments';
import { Chest } from './chest';
import { ChestDrawing } from './chest-drawing';
import { StickerArt } from './stickers';

const headings: Record<SurpriseKind, string> = {
  note: 'A note for you',
  treat: 'A treat for you',
  sticker: 'A sticker for you',
  theme: 'Something for you',
};
const counted = (count: number, one: string, more: string) => (count > 0 ? [`${count} ${count === 1 ? one : more}`] : []);

/**
 * What was in her newest chest, and what she did that day. It stays until she opens the next one. Below it all her treats,
 * because she gets them from the one who gave them, and that can be later.
 */
@Component({
  imports: [ChestDrawing, DatePipe, StickerArt],
  selector: 'app-chest-content',
  template: `
    @if (chest.last(); as last) {
      <section class="panel newest" aria-labelledby="chest">
        @if (last.sticker) {
          <app-sticker-art [sticker]="last.sticker" />
        } @else {
          <app-chest-drawing [open]="true" />
        }
        <h2 #heading id="chest" tabindex="-1">{{ headings[last.kind] }}</h2>
        <p class="title">{{ last.title }}</p>
        @if (last.body) {
          <p class="body">{{ last.body }}</p>
        }
        <div class="day">
          <p class="soft">{{ last.day | date: 'EEEE, MMMM d' }}</p>
          @for (line of recap(); track $index) {
            <p>{{ line }}</p>
          }
        </div>
      </section>
    }
    @if (chest.treats().length > 0) {
      <section class="panel" aria-labelledby="treats">
        <h2 #treats id="treats" tabindex="-1">Your treats</h2>
        <ul>
          @for (treat of chest.treats(); track $index) {
            <li>
              <p class="title">{{ treat.title }}</p>
              @if (treat.body) {
                <p class="body">{{ treat.body }}</p>
              }
              <p class="soft">Opened on {{ treat.openedOn | date: 'MMMM d' }}</p>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    :host:empty {
      display: none;
    }
    section {
      display: grid;
      gap: 0.5rem;
      padding: 1.25rem 1rem;
      scroll-margin-top: 1rem;
      overflow-wrap: anywhere;
    }
    /* The drawing, with what it is beside it. */
    .newest {
      grid-template-columns: auto minmax(0, 1fr);
      gap: 0.25rem 1rem;
    }
    app-chest-drawing,
    app-sticker-art {
      grid-row: 1 / span 2;
      align-self: center;
    }
    app-chest-drawing {
      --box: var(--muted);
      width: 4.5rem;
      height: 4.5rem;
      color: var(--accent);
    }
    .newest h2 {
      align-self: end;
    }
    .newest .body,
    .day {
      grid-column: 1 / -1;
      margin-top: 0.5rem;
    }
    h2 {
      margin: 0;
      outline: none; /* it is no control */
      color: var(--soft-ink);
      font-size: 1rem;
      font-weight: 650;
    }
    .title {
      font-size: 1.25rem;
      font-weight: 700;
      line-height: 1.3;
    }
    .body {
      line-height: 1.6;
      white-space: pre-line;
    }
    ul {
      display: grid;
      gap: 0.75rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      gap: 0.25rem;
    }
    li + li {
      padding-top: 0.75rem;
      border-top: 1px solid var(--line);
    }
    .day {
      padding-top: 0.75rem;
      border-top: 1px solid var(--line);
    }
  `,
})
export class ChestContent {
  protected readonly chest = inject(Chest);
  private readonly moments = inject(Moments);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly treatsHeading = viewChild<ElementRef<HTMLElement>>('treats');
  protected readonly headings = headings;
  protected readonly recap = computed(() => {
    const last = this.chest.last();
    if (!last) return [];
    const { recap } = last;
    const lines = [
      ...recap.lessons.map((title) => `Lesson finished: ${title}`),
      ...counted(recap.reviews, 'old mistake answered right', 'old mistakes answered right'),
      ...counted(recap.mastered, 'mistake mastered', 'mistakes mastered'),
    ];
    // From then on she can earn a chest with less than the plan of a day.
    return lines.length > 0 || last.day >= newRuleFrom ? lines : ["That was a full day's work."];
  });

  constructor() {
    const injector = inject(Injector);
    this.chest.drawn = true;
    inject(DestroyRef).onDestroy(() => (this.chest.drawn = false));
    effect(() => {
      const arrived = this.chest.arrived();
      if (!arrived) return;
      untracked(() => {
        this.chest.arrived.set(null);
        if (arrived.moment) this.moments.report({ kind: arrived.moment });
        afterNextRender(() => this.show(arrived.at === 'chest' ? this.heading() : this.treatsHeading()), { injector });
      });
    });
  }

  private show(place: ElementRef<HTMLElement> | undefined): void {
    const heading = place?.nativeElement;
    heading?.focus({ preventScroll: true });
    heading?.closest('section')?.scrollIntoView?.({ block: 'start' });
  }
}
