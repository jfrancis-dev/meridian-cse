import { DecimalPipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type LessonInfo, lessons } from '../../../../shared/lessons';
import { type Counted, enoughAnswers, type Progress as Numbers, recentAnswers } from '../../../../shared/progress';
import { Api } from '../api';
import { BackLink } from '../back-link';
import { CardArt } from '../mistakes/card-art';
import type { Failure } from '../failure';
import { PractiseTopic } from '../practice/practise-topic';
import { Problem } from '../practice/problem';
import { Session } from '../session';

/** How her newest answers went, in each topic and skill, and one practice to go on with. Never a percentage or a score. */
@Component({
  imports: [BackLink, CardArt, DecimalPipe, PractiseTopic, Problem, RouterLink],
  selector: 'app-progress',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link /></div>
      <h1 #heading tabindex="-1">Progress</h1>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      } @else if (numbers(); as numbers) {
        <section class="panel next" aria-labelledby="next">
          <h2 id="next">A good next step</h2>
          @if (next(); as topic) {
            <p>{{ topic.name }}: {{ resultOf(topic) }}.</p>
            <app-practise-topic [topic]="topic.id" [label]="'Practise ' + topic.name" [quiet]="false" [line]="line" (failed)="keepCode($event)" />
          } @else {
            <p>After {{ enoughAnswers }} answers in a topic, you see here how it goes.</p>
            <app-practise-topic label="Mixed practice" [quiet]="false" [line]="line" (failed)="keepCode($event)" />
          }
        </section>
        <p class="soft">
          @if (numbers.answers > 0) {
            {{ numbers.answers | number }} {{ numbers.answers === 1 ? 'answer' : 'answers' }} so far.
          }
          These numbers show your practice here, not an exam score. The exam gives about 75 seconds for each question, so
          there is no need to hurry.
        </p>
        @for (subtest of numbers.subtests; track subtest.id) {
          <section class="topics" [attr.aria-labelledby]="subtest.id">
            <h2 [id]="subtest.id">{{ subtest.name }}</h2>
            @for (topic of subtest.topics; track topic.id) {
              <details class="panel">
                <summary>
                  <span class="counted">
                    <strong>{{ topic.name }}</strong>
                    <span class="arrow" aria-hidden="true"></span>
                    @if (topic.lately; as lately) {
                      <span class="bar" aria-hidden="true"><span [style.width.%]="(lately.right / lately.of) * 100"></span></span>
                    }
                    <span class="soft">{{ textOf(topic) }}</span>
                  </span>
                </summary>
                <div class="inside">
                  <ul>
                    @for (skill of topic.skills; track skill.id) {
                      <li class="counted">
                        <span>{{ skill.name }}</span>
                        @if (skill.lately; as lately) {
                          <span class="bar" aria-hidden="true"><span [style.width.%]="(lately.right / lately.of) * 100"></span></span>
                        }
                        <span class="soft">{{ textOf(skill) }}</span>
                      </li>
                    }
                  </ul>
                  @if (topic.live > 0) {
                    <app-practise-topic [topic]="topic.id" label="Practise this topic" [line]="line" (failed)="keepCode($event)" />
                  }
                  @for (lesson of lessonsOn(topic.id); track lesson.slug) {
                    <a [routerLink]="['/lessons', lesson.slug]">Lesson: {{ lesson.title }}</a>
                  }
                  @if (topic.missed) {
                    <a routerLink="/mistakes" [queryParams]="{ topic: topic.id }">Your mistakes in this topic</a>
                  }
                </div>
              </details>
            }
          </section>
        }
        <!-- It stands last, so that it moves nothing when it comes. -->
        @if (code(); as id) {
          <p class="soft">If it keeps happening, send this code: {{ id }}</p>
        }
      } @else {
        <app-card-art class="picture" />
        <p class="message" role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    main {
      grid-template-columns: minmax(0, 1fr);
      overflow-wrap: anywhere;
    }
    h2 {
      margin: 0;
      font-size: 1.125rem;
      line-height: 1.3;
    }
    .next {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
      padding: 1rem;
    }
    .topics {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 0.75rem;
      margin-top: 0.5rem;
    }
    /* The summary has the border that says she can tap it. It lies on that of the card. */
    summary {
      display: block; /* or the browser draws its own triangle */
      margin: -1px;
      padding: 0.875rem 1rem;
      border: 1px solid var(--control-line);
      border-radius: 1rem;
      cursor: pointer;
      touch-action: manipulation;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    .counted {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0.375rem 1rem;
    }
    .counted > :not(strong, .arrow) {
      grid-column: 1 / -1;
    }
    .counted .soft {
      text-wrap: balance; /* or "seconds" stands alone on a second line */
    }
    strong {
      font-weight: 650;
    }
    .arrow {
      align-self: start;
      width: 0.625rem;
      height: 0.625rem;
      margin: 0.35rem 0.25rem 0;
      border: solid var(--accent);
      border-width: 0 2px 2px 0;
      transform: rotate(45deg);
      transition: transform 150ms ease-out;
    }
    [open] .arrow {
      margin-top: 0.6rem;
      transform: rotate(225deg);
    }
    .inside {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
      padding: 1rem;
    }
    /* Their own padding is space enough. */
    .inside a + a {
      margin-top: -1rem;
    }
    ul {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    @media (min-width: 48rem) {
      .topics {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .topics h2 {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class Progress {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly enoughAnswers = enoughAnswers;
  /** Below each start button. */
  protected readonly line = 'Up to 10 questions, more of them from what you find hard.';
  protected readonly numbers = signal<Numbers | null>(null);
  protected readonly failure = signal<Failure | null>(null);
  protected readonly next = computed(() => {
    const numbers = this.numbers();
    return numbers?.subtests.flatMap(({ topics }) => topics).find(({ id }) => id === numbers.next);
  });
  /** The code of the newest start that failed. */
  protected readonly code = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus()); // so that a screen reader says where she is
    void this.load();
  }

  protected resultOf({ answers, lately }: Counted): string {
    if (!lately) return '';
    return answers > recentAnswers ? `${lately.right} of your last ${lately.of} right` : `${lately.right} of ${lately.of} right`;
  }

  protected textOf(counted: Counted): string {
    const { answers, lately } = counted;
    if (answers === 0) return 'No answers yet';
    if (!lately) return `Not enough answers yet (${answers} of ${enoughAnswers})`;
    return `${this.resultOf(counted)}, usually ${lately.seconds} ${lately.seconds === 1 ? 'second' : 'seconds'}`;
  }

  protected lessonsOn(topic: string): LessonInfo[] {
    return lessons.filter((lesson: LessonInfo) => lesson.topic === topic);
  }

  /** It stays while she tries again, because a page that gets shorter could move under her finger. */
  protected keepCode(failure: Failure | null): void {
    if (failure?.requestId) this.code.set(failure.requestId);
  }

  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      const numbers = await this.api.progress();
      if (!this.destroyRef.destroyed) this.numbers.set(numbers);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    }
  }
}
