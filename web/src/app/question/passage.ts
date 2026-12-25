import { afterNextRender, Component, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import type { Stimulus } from '../../../../shared/question';

/** Starts open with each question, because some questions name a paragraph by its place. On a phone she can hide it. */
@Component({
  selector: 'app-passage',
  host: { class: 'panel', '[class.closed]': 'closed()' },
  template: `
    <h2 #title>{{ data().title }}</h2>
    @for (paragraph of data().paragraphs; track $index) {
      <p>{{ paragraph }}</p>
    }
    <button type="button" class="quiet" [attr.aria-expanded]="!closed()" (click)="toggle()">
      {{ closed() ? 'Show passage' : 'Hide passage' }}
    </button>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    h2 {
      margin: 0;
      font-size: 1.125rem;
      line-height: 1.3;
      scroll-margin-top: 1rem;
    }
    :host(.closed) p {
      display: none;
    }
    /* Here it stands beside the question, so it always shows. */
    @media (min-width: 48rem) {
      :host(.closed) p {
        display: block;
      }
      button {
        display: none;
      }
    }
  `,
})
export class Passage {
  readonly data = input.required<Extract<Stimulus, { kind: 'passage' }>['data']>();

  private readonly injector = inject(Injector);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  protected readonly closed = signal(false);

  /** The title may be far above the button. */
  protected toggle(): void {
    this.closed.update((closed) => !closed);
    afterNextRender(() => this.title().nativeElement.scrollIntoView?.({ block: 'nearest' }), { injector: this.injector });
  }
}
