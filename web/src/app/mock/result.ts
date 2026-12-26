import { afterNextRender, Component, computed, ElementRef, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MockResult } from '../../../../shared/mock';

/** How a mock went, in words only: no verdict and no colour. It takes the focus when it comes. */
@Component({
  imports: [RouterLink],
  selector: 'app-mock-result',
  template: `
    @let all = result();
    <h1 #heading tabindex="-1">You got {{ all.correct }} of {{ all.total }}</h1>
    <div class="panel result">
      @if (all.xp > 0) {
        <p class="line">+{{ all.xp }} XP</p>
      }
      @for (sentence of sentences(); track sentence) {
        <p>{{ sentence }}</p>
      }
      <ul>
        @for (subtest of all.subtests; track subtest.id) {
          <li><span>{{ subtest.name }}</span>&ngsp;<span>{{ subtest.correct }} of {{ subtest.total }}</span></li>
        }
      </ul>
    </div>
    <a class="main" [routerLink]="['/mock', id(), 'answers']">{{ toAnswers() }}</a>
    <div class="ways">
      <a class="tile" routerLink="/">Back to Today</a>
      <a class="tile" routerLink="/mistakes">Mistake Notebook</a>
    </div>
  `,
  styles: `
    :host {
      display: contents;
    }
    .ways {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
  `,
})
export class Result {
  /** Of the mock. */
  readonly id = input.required<string>();
  readonly result = input.required<MockResult>();
  /** The answers that came after the end. */
  readonly late = input.required<number>();
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  private readonly misses = computed(() => this.result().answered - this.result().correct);
  protected readonly toAnswers = computed(() => {
    const misses = this.misses();
    if (misses === 0) return 'See your answers';
    return misses === 1 ? 'See your miss' : `See your ${misses} misses`;
  });
  protected readonly sentences = computed(() => {
    const { answered, total, minutes } = this.result();
    const [blank, misses, late] = [total - answered, this.misses(), this.late()];
    return [
      blank > 0 ? `${blank} ${blank === 1 ? 'was' : 'were'} blank.` : '',
      late > 0 ? `${late} ${late === 1 ? "answer arrived after the end, so it doesn't" : "answers arrived after the end, so they don't"} count.` : '',
      misses === 1 ? 'Your miss is a card now. It explains every option.' : '',
      misses > 1 ? `Your ${misses} misses are cards now. Each one explains every option.` : '',
      `You used ${minutes.used} of ${minutes.of} minutes.`,
      'This is not a prediction of your exam score.',
    ].filter(Boolean);
  });

  constructor() {
    afterNextRender(() => {
      document.documentElement.scrollTop = 0;
      this.heading().nativeElement.focus({ preventScroll: true });
    });
  }
}
