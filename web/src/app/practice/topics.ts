import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { TopicList } from '../../../../shared/quiz';
import { Api } from '../api';
import type { Failure } from '../failure';
import { CardArt } from '../mistakes/card-art';
import { Session } from '../session';
import { Problem } from './problem';
import { StartPractice } from './start-practice';

type Topic = TopicList['topics'][number];

@Component({
  imports: [CardArt, Problem, RouterLink, StartPractice],
  selector: 'app-topics',
  template: `
    <main class="screen columns">
      <h1>Choose a topic</h1>
      <a routerLink="/">Back to Today</a>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="load()">Try again</button>
      } @else {
        @for (subtest of subtests(); track subtest.id) {
          <section [attr.aria-labelledby]="subtest.id">
            <h2 [id]="subtest.id">{{ subtest.name }}</h2>
            @for (topic of subtest.topics; track topic.id) {
              <app-start-practice [topic]="topic.id" [label]="labelOf(topic)" />
            }
          </section>
        } @empty {
          <p role="status">Getting things ready…</p>
          <app-card-art class="picture" />
        }
      }
    </main>
  `,
  styles: `
    section {
      display: grid;
      gap: 0.75rem;
    }
    h2 {
      margin: 0.5rem 0 0;
      font-size: 1.125rem;
    }
    @media (min-width: 64rem) {
      section {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      h2 {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class Topics {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly topics = signal<Topic[]>([]);
  protected readonly failure = signal<Failure | null>(null);

  /** Topics without questions are left out. */
  protected readonly subtests = computed(() => {
    const subtests = new Map<string, { id: string; name: string; topics: Topic[] }>();
    for (const topic of this.topics().filter((t) => t.live > 0)) {
      const subtest = subtests.get(topic.subtest.id) ?? { ...topic.subtest, topics: [] };
      subtest.topics.push(topic);
      subtests.set(subtest.id, subtest);
    }
    return [...subtests.values()];
  });

  constructor() {
    void this.load();
  }

  /** The count never breaks over two lines. */
  protected labelOf({ name, live }: Topic): string {
    return `${name} (${live}\u00a0${live === 1 ? 'question' : 'questions'})`;
  }

  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      this.topics.set((await this.api.topics()).topics);
    } catch (error) {
      this.failure.set(this.session.checkAccess(error));
    }
  }
}
