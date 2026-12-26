import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, untracked, viewChild } from '@angular/core';
import { newRuleFrom, type SurpriseKind } from '../../../../shared/chest';
import { Moments } from '../moments';
import { Chest } from './chest';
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
  imports: [DatePipe, StickerArt],
  selector: 'app-chest-content',
  template: `
    @if (chest.last(); as last) {
      <section class="panel" aria-labelledby="chest">
        @if (last.sticker) {
          <app-sticker-art [sticker]="last.sticker" />
        } @else {
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <path class="box" d="M12 34h40v24H12z" />
            <path class="box" d="M7 21l37-10 2.3 8.6-37 10z" />
            <path d="M32 34v24M27.500 15.500l2.300 8.700M25 15.500c-6-7-14-3-11 1 2 2.500 6 1 11-1zm0 0c1.500-9 10-9.500 9.500-4.500-.5 3-5 3.500-9.500 4.500z" />
            <path d="M46 30l3-5M53 32l6-3M20 32l-2-2" />
          </svg>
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
    svg {
      width: 5rem;
      height: 5rem;
      fill: none;
      stroke: var(--accent);
      stroke-width: 2.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .box {
      fill: var(--muted);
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
      margin-top: 0.5rem;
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
