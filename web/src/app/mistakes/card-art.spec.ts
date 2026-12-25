import { TestBed } from '@angular/core/testing';
import { CardArt, type Stage, stageOf } from './card-art';

test('the stage follows from the state and the correct reviews in a row', () => {
  expect([-1, 0, 1, 2, 3, 4].map((streak) => stageOf({ state: 'learning', streak }))).toEqual([0, 0, 1, 2, 3, 3]);
  expect([0, 2, 4].map((streak) => stageOf({ state: 'mastered', streak }))).toEqual(['gold', 'gold', 'gold']);
  expect([0, 2, 4].map((streak) => stageOf({ state: 'retired', streak }))).toEqual(['withdrawn', 'withdrawn', 'withdrawn']);
});

test('each stage has its own drawing, only a mastered one has gold, and screen readers skip them all', async () => {
  const drawings = new Map<Stage, string>();
  for (const stage of [0, 1, 2, 3, 'gold', 'withdrawn'] as const) {
    const fixture = TestBed.createComponent(CardArt);
    fixture.componentRef.setInput('stage', stage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.children).toHaveLength(1);
    expect(element.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('.gold'), `${stage}`).toHaveLength(stage === 'gold' ? 1 : 0);
    expect(element.querySelectorAll('.withdrawn'), `${stage}`).toHaveLength(stage === 'withdrawn' ? 1 : 0);
    expect(element.querySelector('.animated')).toBeNull();
    if (typeof stage === 'number' && stage > 0) expect(element.querySelectorAll('.line')).toHaveLength(stage);
    drawings.set(stage, element.innerHTML);
  }
  expect(new Set(drawings.values()).size).toBe(6);
});
