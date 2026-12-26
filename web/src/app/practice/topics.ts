import { Component, computed, inject, signal } from '@angular/core';
import type { TopicList } from '../../../../shared/quiz';
import { Api } from '../api';
import { BackLink } from '../back-link';
import type { Failure } from '../failure';
import { CardArt } from '../mistakes/card-art';
import { Session } from '../session';
import { Problem } from './problem';
import { StartPractice } from './start-practice';

type Topic = TopicList['topics'][number];

@Component({
  imports: [BackLink, CardArt, Problem, StartPractice],
  selector: 'app-topics',
  template: `
    <main class="screen columns">
      <div class="top"><app-back-link /></div>
      <h1>Choose a topic</h1>
      @if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="load()">Try again</button>
      } @else {
        @for (subtest of subtests(); track subtest.id) {
          <section [attr.aria-labelledby]="subtest.id">
            <h2 [id]="subtest.id">{{ subtest.name }}</h2>
            @for (topic of subtest.topics; track topic.id) {
              <app-start-practice [topic]="topic.id" [label]="topic.name" [note]="noteOf(topic)" />
            }
          </section>
        } @empty {
          <app-card-art class="picture" />
          <p class="message" role="status">Getting things ready…</p>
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
    @media (min-width: 48rem) {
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

  /** Only if a practice would be shorter than she expects. */
  protected noteOf({ live }: Topic): string {
    return live < 10 ? `${live} ${live === 1 ? 'question' : 'questions'}` : '';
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
