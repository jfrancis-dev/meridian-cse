import { TestBed } from '@angular/core/testing';
import type { PublicQuestion } from '../../../../shared/question';
import { Question } from './question';

test.each(['constructor', 'toString', '__proto__'])('a kind called "%s" says that it cannot be shown', async (kind) => {
  const fixture = TestBed.createComponent(Question);
  fixture.componentRef.setInput('question', {
    id: 'q-1', version: 1, topic: 't', skill: 's', stem: 'Stem', stimulus: { kind, data: {} },
    options: [1, 2, 3, 4].map((position) => ({ position, body: `Option ${position}`, visual: null })),
  } as unknown as PublicQuestion);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  expect(element.textContent).toContain("This question can't be shown yet.");
  expect(element.querySelector('button')).toBeNull();
});
