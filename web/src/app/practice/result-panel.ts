import {
  afterNextRender, Component, computed, contentChild, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild,
} from '@angular/core';
import type { PublicQuestion } from '../../../../shared/question';
import type { Feedback } from '../../../../shared/quiz';
import { MissReason } from '../mistakes/miss-reason';
import { RichText } from '../question/rich-text';
import { Explanation } from './explanation';
import { Problem } from './problem';

/**
 * What an answer led to, at the bottom of the screen: a short result, and the full explanation if she asks for it.
 * The player puts its problem and its one main button into it. Give each question its own, or it would start open.
 */
@Component({
  imports: [Explanation, MissReason, RichText],
  selector: 'app-result-panel',
  host: {
    '[class.open]': 'open()',
    '[class.early]': 'early()',
    '[class.explained]': 'explained()',
    '(document:focusin)': 'focused($event.target)',
  },
  template: `
    @let result = feedback();
    <div #summary class="summary">
      <!-- Always there, or a screen reader would not say what comes into it. -->
      <p #status class="status" [class.right]="result?.correct" [class.wrong]="result && !result.correct" role="status" tabindex="-1">
        @if (result) {
          @if (result.correct) {
            Correct
          } @else {
            Not correct.<span class="visually-hidden"> The correct answer is: <app-rich-text [text]="correctAnswer()" /></span>
          }
        } @else if (checking()) {
          Checking your answer…
        }
      </p>
      @if (result?.xp; as xp) {
        <p class="soft">+{{ xp }} XP</p>
      }
      <ng-content select="app-problem" />
      @if (result) {
        @if (!explained()) {
          <p class="reason"><app-rich-text [text]="result.rationales[result.chosen] ?? ''" /></p>
        }
        @if (!result.correct) {
          <app-miss-reason [questionId]="question().id" [reason]="result.reason" />
        }
      }
    </div>
    @if (result && explained()) {
      <app-explanation
        #explanation tabindex="-1" role="region" aria-label="Explanation" [question]="question()" [explanation]="result"
      />
    }
    <div #actions class="actions">
      @if (result && !explained()) {
        <button type="button" class="quiet" (click)="explain()">Explain more</button>
      }
      <ng-content />
    </div>
  `,
  styles: `
    /* Until there is something to show, it takes no place. */
    :host {
      position: absolute;
    }
    :host(.open) {
      position: sticky;
      bottom: 0;
      z-index: 1;
      display: flex;
      flex-direction: column;
      /* At most 60% (specs/F4.md), and with 58% four short options with their marks fit above it at 375 x 667. */
      max-height: 58vh;
      max-height: 58svh;
      margin: auto -1.25rem 0;
      border: 1px solid var(--line);
      border-bottom: 0;
      border-radius: 1rem 1rem 0 0;
      background: var(--card);
      animation: slide 180ms ease-out;
    }
    /* A normal save is faster than this, and then it doesn't flicker. */
    :host(.early) {
      visibility: hidden;
      animation: none;
    }
    /* So short that a quick tap already hits the buttons while they move. */
    @keyframes slide {
      from {
        transform: translateY(1rem);
      }
    }
    .summary {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0.5rem 1rem;
    }
    .summary > * {
      grid-column: 1 / -1;
    }
    .status {
      font-size: 1.125rem;
      font-weight: 650;
    }
    .status:has(+ .soft) {
      grid-column: 1;
    }
    .status + .soft {
      grid-column: 2;
    }
    .right {
      color: var(--right);
    }
    .wrong {
      color: var(--problem);
    }
    .right::before {
      content: '✓ ';
      content: '✓ ' / '';
    }
    .wrong::before {
      content: '✗ ';
      content: '✗ ' / '';
    }
    .reason {
      overflow-wrap: anywhere;
    }
    /* The padding leaves room for the ring of what has the focus. */
    :host(.open) .summary {
      min-height: 0;
      padding: 0.75rem 1.25rem 0.5rem;
      overflow-y: auto;
    }
    :host(.open) .actions {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: 0.5rem 1.25rem max(0.75rem, env(safe-area-inset-bottom));
    }
    .actions button {
      flex: 1 1 auto;
    }
    .actions:empty {
      display: none;
    }
    /* Now the result is a part of the page, and only the buttons stay at the bottom. */
    :host(.explained) {
      display: contents;
    }
    :host(.explained) .summary {
      padding: 0;
      overflow: visible;
    }
    :host(.explained) .actions {
      position: sticky;
      bottom: 0;
      z-index: 1;
      margin: auto -1.25rem 0;
      border-top: 1px solid var(--line);
      background: var(--page);
    }
    app-explanation {
      scroll-margin-top: 0.5rem;
      outline: none;
    }
    /* On a phone on its side the result is a part of the page at once, and only the buttons stay. */
    @media (max-height: 30rem) {
      :host(.open) {
        display: contents;
      }
      :host(.open) .summary {
        padding: 0;
        overflow: visible;
      }
      :host(.open) .actions {
        position: sticky;
        bottom: 0;
        z-index: 1;
        margin: auto -1.25rem 0;
        border-top: 1px solid var(--line);
        background: var(--page);
      }
    }
    /* Here it is as wide as the question with its passage, and ends below it if there is room. */
    @media (min-width: 48rem) {
      :host(.open) {
        margin-inline: 0;
        border-bottom: 1px solid var(--line);
        border-radius: 1rem;
      }
      :host(.explained) .actions {
        margin-inline: 0;
        padding-inline: 0;
      }
      app-explanation {
        max-width: 48rem; /* longer lines are hard to read */
      }
    }
    @media (min-width: 48rem) and (max-height: 30rem) {
      :host(.open) .actions {
        margin-inline: 0;
        padding-inline: 0;
      }
    }
  `,
})
export class ResultPanel {
  readonly question = input.required<PublicQuestion>();
  readonly feedback = input<Feedback | null>(null);
  /** The answer is on its way. */
  readonly checking = input(false);
  /** Something went wrong, now or in an earlier try for the same answer. */
  readonly failed = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly status = viewChild.required<ElementRef<HTMLElement>>('status');
  private readonly summary = viewChild.required<ElementRef<HTMLElement>>('summary');
  private readonly actions = viewChild.required<ElementRef<HTMLElement>>('actions');
  private readonly problem = contentChild(Problem, { read: ElementRef<HTMLElement> });
  private readonly explanation = viewChild('explanation', { read: ElementRef<HTMLElement> });

  protected readonly explained = signal(false);
  protected readonly open = computed(() => !!this.feedback() || this.checking() || this.failed());
  /** The first 400 ms of a save. A timer ends it, because with reduced motion an animation has no delay. */
  protected readonly early = signal(false);
  protected readonly correctAnswer = computed(
    () => this.question().options.find((o) => o.position === this.feedback()?.answer)?.body ?? '',
  );

  constructor() {
    let asked = false;
    effect(() => {
      if (!this.feedback()) asked = true;
      else if (asked) afterNextRender(() => this.showMarks(), { injector: this.injector }); // not after a refresh
    });
    effect((onCleanup) => {
      const early = this.checking() && !this.failed();
      this.early.set(early);
      if (!early) return;
      const timer = setTimeout(() => this.early.set(false), 400);
      onCleanup(() => clearTimeout(timer));
    });
    // She may have scrolled past the place of the problem, in the page or in the short result.
    effect(() => {
      const problem = this.problem()?.nativeElement;
      if (!problem) return;
      afterNextRender(
        () => {
          problem.scrollIntoView?.({ block: 'nearest' });
          if (!untracked(this.feedback)) this.showMarks(); // last, because its smooth scroll would be cut off
        },
        { injector: this.injector },
      );
    });
  }

  focusStatus(): void {
    this.status().nativeElement.focus();
  }

  protected explain(): void {
    this.explained.set(true);
    afterNextRender(
      () => {
        const explanation = this.explanation()?.nativeElement;
        explanation?.focus({ preventScroll: true });
        explanation?.scrollIntoView?.({ block: 'start' });
      },
      { injector: this.injector },
    );
  }

  /** The panel has just come, perhaps over the options. She must see which one was right, and if there is room, also hers. */
  private showMarks(): void {
    const focused = document.activeElement?.matches(':focus-visible') ? document.activeElement : null;
    const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.keepClear(
      [this.inQuestion('.options'), focused, this.inPage() ? this.summary().nativeElement : null],
      calm ? 'instant' : 'smooth',
      this.marks(),
    );
  }

  /** The right option, and hers if it was another one. */
  private marks(): (Element | null | undefined)[] {
    return [this.inQuestion('button.right'), this.inQuestion('button.wrong')];
  }

  private inQuestion(selector: string): Element | null | undefined {
    return this.host.nativeElement.closest('app-question')?.querySelector(selector);
  }

  /** What the keyboard has reached must not be under the panel. The browser has scrolled it only into the window. */
  protected focused(target: EventTarget | null): void {
    if (!this.open() || !(target instanceof HTMLElement)) return;
    requestAnimationFrame(() => {
      if (!target.matches(':focus-visible')) return;
      // The result takes the focus by itself after "Try again", so it may not push the marks off the screen.
      this.keepClear([target], 'instant', target === this.status().nativeElement ? this.marks() : []);
    });
  }

  /**
   * Scrolls down until each of these ends above what sticks at the bottom, but never so far that its top is lost.
   * The marks come first: the page stops, or goes back up, where the first one is on the screen, and the next one if both fit.
   */
  private keepClear(elements: (Element | null | undefined)[], behavior: ScrollBehavior, marks: (Element | null | undefined)[] = []): void {
    const cover = (this.inPage() ? this.actions() : this.host).nativeElement;
    // Its place once it stands still: it may be sliding in now.
    const edge = window.innerHeight - cover.offsetHeight - 8;
    /** The least and the most to scroll to have all of it on the screen, or its top if it is too tall. */
    const range = (element: Element) => {
      const box = element.getBoundingClientRect();
      // Where it will stand: right after the tap, her option is still a little lower and moves back.
      const sunk = Number(getComputedStyle(element).transform.split(',')[5]?.replace(')', '') ?? 0);
      const [top, bottom] = [box.top - sunk, box.bottom - sunk];
      return { least: Math.min(bottom - edge, top - 8), most: top - 8 };
    };
    let [least, most] = [-window.scrollY, Infinity];
    for (const mark of marks) {
      if (!mark) continue;
      const own = range(mark);
      if (own.least > most || own.most < least) continue; // no room for it as well
      [least, most] = [Math.max(least, own.least), Math.min(most, own.most)];
    }
    const wanted = elements.filter((e) => !!e && !cover.contains(e)).map((e) => range(e!).least);
    const by = Math.min(Math.max(0, least, ...wanted), most);
    if (by) window.scrollBy({ top: by + this.heldBack(by, [...marks, ...elements]), behavior });
  }

  /** The result is a part of the page, and only the buttons stick. */
  private inPage(): boolean {
    return getComputedStyle(this.host.nativeElement).display === 'contents';
  }

  /** Beside a passage the options stay in place for a part of the scroll. How much further the page must go for that. */
  private heldBack(by: number, elements: (Element | null | undefined)[]): number {
    const side = this.host.nativeElement.closest('app-question')?.querySelector('.side');
    if (!side || !elements.some((element) => element && side.contains(element))) return 0;
    const { position, top } = getComputedStyle(side);
    if (position !== 'sticky') return 0;
    const [box, body] = [side.getBoundingClientRect(), side.parentElement!.getBoundingClientRect()];
    const free = box.top - parseFloat(top); // so far it moves with the page
    return by > free ? Math.max(0, body.bottom - box.bottom) : 0;
  }
}
