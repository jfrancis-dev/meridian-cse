import { CdkDrag, type CdkDragDrop, type CdkDragMove, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

export interface SorterStep {
  prompt: string;
  /** What one card is, as one word with a capital letter. "Conclusion" if left out. */
  item?: string;
  buckets: string[];
  /** `bucket` is the place of the right bucket, from 0. `feedback` says why it is the right one. */
  items: { text: string; bucket: number; feedback: string }[];
}

/** She puts one item at a time into a bucket: by a tap on the bucket, by drag, or by keyboard. */
@Component({
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, NextStep, StepReply],
  selector: 'app-sorter',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves" cdkDropListGroup>
      <div>
      <p class="soft">{{ item() }} {{ index() + 1 }} of {{ step().items.length }}</p>
      <div class="place" cdkDropList cdkDropListSortingDisabled [attr.data-text]="current().text">
        @if (!sorted()) {
          @for (item of [current()]; track item) {
            <p #card class="card" tabindex="-1" cdkDrag (cdkDragMoved)="look($event)" (cdkDragEnded)="under.set(null)">{{
              item.text
            }}</p>
          }
        }
      </div>
      </div>
      <div>
      @for (bucket of step().buckets; track $index) {
        <div
          class="bucket" [class.under]="under() === $index" [attr.data-bucket]="$index"
          cdkDropList cdkDropListSortingDisabled (cdkDropListDropped)="drop($event, $index)"
        >
          <button type="button" class="quiet" [class]="marks.of($index)" [attr.aria-disabled]="sorted()" (click)="place($index)">{{ bucket }}</button>
          @if (inBucket($index); as items) {
            <ul [attr.aria-label]="'In “' + bucket + '”'">
              @for (item of items; track item) {
                <li>{{ item.text }}</li>
              }
            </ul>
          }
        </div>
      }
      <div #after class="after">
        <app-step-reply [reply]="reply()" />
        @if (sorted()) {
          @if (index() === step().items.length - 1) {
            <app-next-step />
          } @else {
            <button type="button" (click)="nextItem()">Next {{ item().toLowerCase() }}</button>
          }
        }
      </div>
      </div>
    </div>
  `,
  styles: [puzzleStyles, `
    /* This card can be dragged, so it has a border. */
    .card,
    .place::after {
      grid-area: 1 / 1;
      padding: 1rem;
      border: 2px solid var(--control-line);
      border-radius: 1rem;
      font-size: 1.125rem;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .card {
      background: var(--card);
      color: var(--ink);
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      animation: deal 220ms ease-out;
    }
    @keyframes deal {
      from {
        transform: translateX(1rem) rotate(1deg);
      }
    }
    .place {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
    /* The same text, unseen. It keeps the height while the card is away. */
    .place::after {
      content: attr(data-text);
      visibility: hidden;
    }
    .cdk-drag-preview {
      border-color: var(--accent);
    }
    .cdk-drag-placeholder {
      opacity: 0.4;
    }
    .bucket .cdk-drag-placeholder {
      display: none;
    }
    .bucket {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      border-radius: 0.75rem;
    }
    /* Outside the bucket, because the card above it is as wide. */
    .bucket.under {
      outline: 3px dashed var(--accent);
      outline-offset: 5px;
      background: var(--card);
    }
    /* It only waits for the button that goes on, so it stays easy to read. */
    .bucket button[aria-disabled='true'] {
      opacity: 1;
      cursor: default;
    }
    ul {
      display: grid;
      gap: 0.25rem;
      margin: 0.375rem 0 0.25rem;
      padding-inline-start: 1.75rem;
      overflow-wrap: anywhere;
    }
    li {
      animation: land 220ms ease-out;
    }
    @keyframes land {
      from {
        transform: translateY(-0.5rem);
      }
    }
  `],
})
export class Sorter {
  readonly step = input.required<SorterStep>();

  private readonly page = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  protected readonly item = computed(() => this.step().item ?? 'Conclusion');
  protected readonly index = signal(0);
  protected readonly current = computed(() => this.step().items[this.index()]!);
  /** True once the current item is in its bucket. */
  protected readonly sorted = signal(false);
  protected readonly marks = new Marks<number>();
  protected readonly reply = signal<Reply>([]);
  /** The bucket below her finger while she drags. */
  protected readonly under = signal<number | null>(null);

  /** The items that are already in this bucket, or null. */
  protected inBucket(bucket: number): SorterStep['items'] | null {
    const items = this.step().items.slice(0, this.index() + (this.sorted() ? 1 : 0)).filter((item) => item.bucket === bucket);
    return items.length > 0 ? items : null;
  }

  protected place(bucket: number): void {
    if (this.sorted()) return;
    const item = this.current();
    const right = item.bucket === bucket;
    const name = this.step().buckets[bucket];
    this.sorted.set(right);
    this.marks.set(bucket, right);
    this.reply.set([{ verdict: right ? `✓ ${name}.` : `✗ Not “${name}”.`, why: item.feedback }]);
    showAfter(this.after, this.injector);
  }

  /** The CDK also names the last bucket she passed when she lets go outside of all. */
  protected drop({ container, previousContainer, isPointerOverContainer }: CdkDragDrop<unknown>, bucket: number): void {
    if (container !== previousContainer && isPointerOverContainer) this.place(bucket);
  }

  /** The card itself lets the pointer through while she drags it. */
  protected look({ pointerPosition: { x, y } }: CdkDragMove): void {
    const bucket = this.page.elementFromPoint(x, y)?.closest('[data-bucket]')?.getAttribute('data-bucket');
    this.under.set(bucket ? Number(bucket) : null);
  }

  protected nextItem(): void {
    if (!this.sorted()) return;
    this.index.update((index) => index + 1);
    this.sorted.set(false);
    this.marks.clear();
    this.reply.set([]);
    afterNextRender(() => this.card()?.nativeElement.focus(), { injector: this.injector });
  }
}
