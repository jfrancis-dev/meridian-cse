import { signal } from '@angular/core';

/** Which answers she has tried at the current question, and if each was right. `puzzleStyles` draws it on the buttons. */
export class Marks<Answer> {
  private readonly tried = signal<ReadonlyMap<Answer, boolean>>(new Map());

  set(answer: Answer, right: boolean): void {
    this.tried.update((tried) => new Map(tried).set(answer, right));
  }

  clear(): void {
    this.tried.set(new Map());
  }

  /** The class of its button. */
  of(answer: Answer): 'yes' | 'no' | '' {
    const right = this.tried().get(answer);
    return right === undefined ? '' : right ? 'yes' : 'no';
  }
}
