import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import type { MistakeCard } from '../../../../shared/mistakes';

/** Says in words where a mistake stands, and what happened to its question. The server decides what is due. */
@Component({
  imports: [DatePipe],
  selector: 'app-mistake-state',
  template: `
    @let card = mistake();
    <p class="state">
      @switch (card.state) {
        @case ('mastered') { Mastered }
        @case ('retired') { Withdrawn }
        @default {
          @if (card.due) {
            Due now
          } @else if (card.dueOn) {
            Next review {{ card.dueOn | date: 'MMMM d' }}
          } @else {
            No more reviews before the exam
          }
        }
      }
    </p>
    @if (card.state === 'learning') {
      <p class="soft">{{ card.streak }} of 4 correct reviews in a row</p>
    }
    @switch (card.notice) {
      @case ('withdrawn') { <p class="notice">No longer in the app. You can still read it here.</p> }
      @case ('mastered_before') { <p class="notice">Mastered before a correction</p> }
      @case ('corrected') { <p class="notice">This question was corrected</p> }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.25rem;
    }
    .state {
      font-weight: 650;
    }
    .notice {
      padding-inline-start: 0.75rem;
      border-inline-start: 3px solid var(--accent);
    }
  `,
})
export class MistakeState {
  readonly mistake = input.required<MistakeCard>();
}
