import { Component, computed, input } from '@angular/core';

export type Segment = { text: string; bold: boolean } | { blank: true; bold: boolean };

/** Splits bank text into plain text, `**bold**` and `___` blanks. Everything else stays as typed. */
export function parseRichText(text: string): Segment[] {
  const segments: Segment[] = [];
  // With one group in the pattern, split() puts the bold parts at the odd places.
  text.split(/\*\*(.+?)\*\*/).forEach((part, index) => {
    const bold = index % 2 === 1;
    for (const piece of part.split(/(_{3,})/)) {
      if (piece.startsWith('___')) segments.push({ blank: true, bold });
      else if (piece) segments.push({ text: piece, bold });
    }
  });
  return segments;
}

// The template is one line because a space between the tags would show up in the text.
@Component({
  selector: 'app-rich-text',
  template: `@for (segment of segments(); track $index) {@if ('text' in segment) {<span [class.bold]="segment.bold">{{ segment.text }}</span>} @else {<span class="blank"><span class="visually-hidden">blank</span></span>}}`,
  styles: `
    :host {
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .bold {
      font-weight: 700;
    }
    .blank {
      position: relative;
      display: inline-block;
      width: 3.5em;
      height: 1em;
      border-bottom: 2px solid currentColor;
    }
  `,
})
export class RichText {
  readonly text = input.required<string>();
  protected readonly segments = computed(() => parseRichText(this.text()));
}
