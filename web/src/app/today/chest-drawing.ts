import { Component, input } from '@angular/core';

/** Her chest, closed or open. It has the size and the colour of its place. */
@Component({
  selector: 'app-chest-drawing',
  template: `
    <svg [attr.viewBox]="open() ? '4 7 56 54' : '4 4 40 40'" preserveAspectRatio="xMinYMid" aria-hidden="true">
      @if (open()) {
        <path class="box" d="M12 34h40v24H12z" />
        <path class="box" d="M7 21l37-10 2.3 8.6-37 10z" />
        <path d="M32 34v24M27.5 15.5l2.3 8.7M25 15.5c-6-7-14-3-11 1 2 2.5 6 1 11-1zm0 0c1.5-9 10-9.5 9.5-4.5-.5 3-5 3.5-9.5 4.5z" />
        <path d="M46 30l3-5M53 32l6-3M20 32l-2-2" />
      } @else {
        <path class="box" d="M9 22h30v20H9z" />
        <g class="lid"><path class="box" d="M6 14h36v8H6zM24 14c-4-9-13-9-12-3 1 3 6 3 12 3zm0 0c4-9 13-9 12-3-1 3-6 3-12 3z" /></g>
        <path d="M24 22v20" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
      fill: none;
      stroke: currentColor;
      stroke-width: 2.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .box {
      fill: var(--box, none);
    }
    /* Something is in there. It hops twice, and then it waits. */
    :host(.waits) .lid {
      transform-origin: 6px 22px;
      animation: hop 600ms ease-in-out 500ms 2;
    }
    @keyframes hop {
      40% {
        transform: translateY(-3px) rotate(-7deg);
      }
    }
  `,
})
export class ChestDrawing {
  readonly open = input(false);
}
