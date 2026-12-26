import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { bossAnswers, bossHits, bossSize, type PathReply, type PathTopic } from '../../../../shared/path';
import { Api } from '../api';
import { BackLink } from '../back-link';
import { CardArt } from '../mistakes/card-art';
import type { Failure } from '../failure';
import { PractiseTopic } from '../practice/practise-topic';
import { Problem } from '../practice/problem';
import { Session } from '../session';

/** All topics in a good order. Each has one next step: its lesson, a practice or its boss. A beaten boss lights it up. */
@Component({
  imports: [BackLink, CardArt, PractiseTopic, Problem, RouterLink],
  selector: 'app-path',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link /></div>
      <h1 #heading tabindex="-1">Path</h1>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      } @else if (path(); as path) {
        <div class="subtests">
          @for (subtest of path.subtests; track subtest.id) {
            <section [attr.aria-labelledby]="subtest.id">
              <h2 [id]="subtest.id">{{ subtest.name }}</h2>
              <ol>
                @for (topic of subtest.topics; track topic.id) {
                  @let lit = topic.boss === 'beaten';
                  <li>
                    <span class="node" [class.lit]="lit" aria-hidden="true">{{ lit ? '✓' : $index + 1 }}</span>
                    <div class="topic">
                      <h3>{{ topic.name }}</h3>
                      @if (linkOf(topic); as link) {
                        <a [class]="topic.id === path.next ? 'main' : 'tile'" [routerLink]="link.to">{{ link.text }}</a>
                        <p class="soft">{{ lineOf(topic) }}</p>
                      } @else if (topic.live > 0) {
                        <app-practise-topic
                          [kind]="topic.boss === 'ready' ? 'boss' : 'practice'" [topic]="topic.id"
                          [label]="topic.boss === 'ready' ? 'Meet the ' + topic.name + ' boss' : 'Practise ' + topic.name"
                          [line]="lineOf(topic)" [gold]="lit" [quiet]="topic.id !== path.next" (failed)="keepCode($event)"
                        />
                      } @else {
                        <p class="gold">{{ lineOf(topic) }}</p>
                      }
                    </div>
                  </li>
                }
              </ol>
            </section>
          }
        </div>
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
    .subtests {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 2.5rem 2rem;
    }
    h2,
    h3 {
      margin: 0;
      font-size: 1.125rem;
      line-height: 1.3;
    }
    h3 {
      font-size: 1rem;
      line-height: 1.5;
    }
    ol {
      margin: 1rem 0 0;
      padding: 0;
      list-style: none;
    }
    /* With large text the node stays small, so that the words beside it have room. */
    li {
      --node: min(2.25rem, 12vw);
      position: relative;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      column-gap: min(0.75rem, 3.5vw);
      padding-bottom: 1.75rem;
    }
    li:last-child {
      padding-bottom: 0;
    }
    /* From this node to the next one. */
    li:not(:last-child)::before {
      content: '';
      position: absolute;
      inset: 0 auto 0 calc(var(--node) / 2 - 1px);
      width: 2px;
      background: var(--control-line);
    }
    .node {
      position: relative; /* above the line */
      display: grid;
      place-items: center;
      width: var(--node);
      height: var(--node);
      border: 2px solid var(--control-line);
      border-radius: 50%;
      background: var(--card);
      font-weight: 650;
      line-height: 1;
    }
    .lit {
      border-color: var(--gold);
      background: var(--gold);
      color: var(--on-accent);
    }
    .topic {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
      padding-top: 0.375rem; /* the name stands beside the middle of the node */
    }
    .topic a {
      text-align: center; /* as in a button */
    }
    /* Or one word stands alone on the last line. */
    .topic p {
      text-wrap: balance;
    }
    .gold {
      color: var(--gold);
      font-weight: 600;
    }
    @media (min-width: 48rem) {
      .subtests {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .topic a {
        justify-self: start;
      }
    }
  `,
})
export class Path {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly path = signal<PathReply | null>(null);
  protected readonly failure = signal<Failure | null>(null);
  /** The code of the newest start that failed. */
  protected readonly code = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus()); // so that a screen reader says where she is
    void this.load();
  }

  /** The next step of a topic if it is a link. Otherwise it is a button that starts something. */
  protected linkOf({ name, boss, lesson, open }: PathTopic): { to: string[]; text: string } | null {
    if (boss === 'open' && open) {
      const text = open.answered < open.total ? `Continue the ${name} boss (${open.answered} of ${open.total} answered)` : 'See how it went';
      return { to: ['/practice', open.id], text };
    }
    return boss === 'closed' && lesson ? { to: ['/lessons', lesson.slug], text: `Lesson: ${lesson.title}` } : null;
  }

  protected lineOf({ boss, lesson, answers }: PathTopic): string {
    const toGo = answers < bossAnswers ? `${bossAnswers} answers (${answers} so far)` : null;
    switch (boss) {
      case 'closed': return `The boss comes after ${[lesson && 'this lesson', toGo].filter(Boolean).join(' and ')}.`;
      case 'ready': return `${bossSize} questions, and ${bossHits} right answers win. No clock, and losing costs nothing.`;
      case 'open': return `${bossHits} right answers win. Take your time.`;
      case 'waiting': return 'You can meet the boss again tomorrow.';
      case 'beaten': return '✓ Boss beaten';
      case 'none': return 'There are not enough questions for a boss yet.';
    }
  }

  /** It stays while she tries again, because a page that gets shorter could move under her finger. */
  protected keepCode(failure: Failure | null): void {
    if (failure?.requestId) this.code.set(failure.requestId);
  }

  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      const path = await this.api.path();
      if (!this.destroyRef.destroyed) this.path.set(path);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    }
  }
}
