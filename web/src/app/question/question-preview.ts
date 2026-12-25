import { Component, signal } from '@angular/core';
import type { PublicQuestion } from '../../../../shared/question';
import { Question } from './question';

interface Example {
  question: PublicQuestion;
  result: { chosen: number; answer: number } | null;
}

/** For development only: the production build leaves this page out (see app.routes.ts). */
@Component({
  imports: [Question],
  selector: 'app-question-preview',
  template: `
    <main class="screen">
      <h1>Question preview</h1>
      @if (failed()) {
        <p>There are no questions here. The test e2e/question.spec.ts supplies them.</p>
      }
      @for (example of examples(); track $index) {
        <app-question [question]="example.question" [result]="example.result" />
      }
    </main>
  `,
  styles: `
    app-question + app-question {
      padding-top: 1.5rem;
      border-top: 1px solid var(--line);
    }
  `,
})
export class QuestionPreview {
  protected readonly examples = signal<Example[]>([]);
  protected readonly failed = signal(false);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.examples.set((await (await fetch('/dev/questions.json')).json()) as Example[]);
    } catch {
      this.failed.set(true);
    }
  }
}
