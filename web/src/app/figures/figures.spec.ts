import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Figure, PublicQuestion } from '../../../../shared/question';
import type { Explanation as Solved } from '../../../../shared/quiz';
import { Explanation } from '../practice/explanation';
import { Question } from '../question/question';
import { FigurePicture, inWords } from './figure';
import { FigureSeries } from './figure-series';

async function show(component: Type<unknown>, inputs: Record<string, unknown>): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const numbers = (element: Element, ...names: string[]) => names.map((name) => Number(element.getAttribute(name)));

/** Reads the figure back from what is drawn. */
function drawn(element: Element): Figure {
  const [x, y] = numbers(element.querySelector('circle')!, 'cx', 'cy') as [number, number];
  return { dot: `${y < 50 ? 'top' : 'bottom'}-${x < 50 ? 'left' : 'right'}`, bars: element.querySelectorAll('.bar').length };
}

const row: Figure[] = [
  { dot: 'top-left', bars: 1 }, { dot: 'top-right', bars: 2 }, { dot: 'bottom-right', bars: 3 }, { dot: 'bottom-left', bars: 4 },
  { dot: 'top-left', bars: 5 },
];
const bodies = ['Dot at top left, 2 bars', 'Dot at top right, 1 bar', 'Dot at bottom left, 4 bars', 'Dot at bottom right, 4 bars'];
const pictures: Figure[] = [
  { dot: 'top-left', bars: 2 }, { dot: 'top-right', bars: 1 }, { dot: 'bottom-left', bars: 4 }, { dot: 'bottom-right', bars: 4 },
];
const question: PublicQuestion = {
  id: 'q-1', version: 1, topic: 'logic', skill: 'logic-figure', stem: 'Which figure comes next in the series?',
  stimulus: { kind: 'figure_series', data: { renderer: 'dot-and-bars', figures: row.slice(0, 3) } },
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: bodies[position - 1]!, visual: pictures[position - 1]! })),
};

test.each(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const)('the dot is at the %s, and touches no bar and no frame', async (dot) => {
  for (const bars of [1, 2, 3, 4, 5, 6]) {
    const element = await show(FigurePicture, { data: { dot, bars } });
    expect(drawn(element)).toEqual({ dot, bars });
    const [cx, cy, r] = numbers(element.querySelector('circle')!, 'cx', 'cy', 'r') as [number, number, number];
    expect([cx, cy].every((at) => at - r > 3 && at + r < 97)).toBe(true);
    const boxes = [...element.querySelectorAll('.bar')].map((bar) => numbers(bar, 'x', 'y', 'width', 'height') as [number, number, number, number]);
    for (const [x, y, width, height] of boxes) {
      const [nearX, nearY] = [Math.min(Math.max(cx, x), x + width), Math.min(Math.max(cy, y), y + height)];
      expect(Math.hypot(cx - nearX, cy - nearY)).toBeGreaterThan(r);
    }
    // Apart from each other, and in the middle.
    boxes.slice(1).forEach(([x], i) => expect(x).toBeGreaterThan(boxes[i]![0] + boxes[i]![2]));
    expect(boxes[0]![0] + boxes.at(-1)![0] + 5).toBe(100);
  }
});

test('the words say only what is drawn', () => {
  expect(inWords({ dot: 'top-left', bars: 1 })).toBe('dot at top left, 1 bar');
  expect(inWords({ dot: 'bottom-right', bars: 3 })).toBe('dot at bottom right, 3 bars');
});

test.each([3, 5])('a row shows its %i figures in order, each with its words and nothing else', async (length) => {
  const element = await show(FigureSeries, { data: { renderer: 'dot-and-bars', figures: row.slice(0, length) } });
  const figures = [...element.querySelectorAll('app-figure')];
  expect(figures.map(drawn)).toEqual(row.slice(0, length));
  expect(figures.every((f) => f.getAttribute('role') === 'img' && f.querySelector('svg')!.getAttribute('aria-hidden') === 'true')).toBe(true);
  expect(figures.map((f) => f.getAttribute('aria-label'))).toEqual(
    row.slice(0, length).map((figure, i) => `Figure ${i + 1} of ${length}: ${inWords(figure)}`),
  );
  expect(figures[0]!.getAttribute('aria-label')).toBe(`Figure 1 of ${length}: dot at top left, 1 bar`);
  expect(element.textContent!.trim()).toBe('');
});

test('a question shows its row, and draws its options with their words for screen readers only', async () => {
  const element = await show(Question, { question });
  expect([...element.querySelectorAll('app-figure-series app-figure')].map(drawn)).toEqual(row.slice(0, 3));
  expect(element.querySelector('.options')!.classList.contains('pictures')).toBe(true);
  const buttons = [...element.querySelectorAll('.options button')];
  expect(buttons.map((b) => drawn(b.querySelector('app-figure')!))).toEqual(question.options.map((o) => o.visual));
  // The name of the button: its words once, hidden, and nothing from the drawing.
  expect(buttons.map((b) => b.textContent!.trim())).toEqual(question.options.map((o) => o.body));
  expect(buttons.map((b) => b.querySelector('.visually-hidden')!.textContent!.trim())).toEqual(question.options.map((o) => o.body));
  expect(buttons.every((b) => b.querySelector('app-figure svg')!.getAttribute('aria-hidden') === 'true')).toBe(true);
});

test('after a miss both options say in words how it went, and keep their picture and name', async () => {
  const element = await show(Question, { question, result: { chosen: 1, answer: 4 } });
  const buttons = [...element.querySelectorAll('.options button')];
  expect(buttons.map((b) => b.querySelector('.verdict')?.textContent)).toEqual([undefined, '✗ Your answer', '✓ Correct answer', undefined]);
  expect(buttons[2]!.textContent).toContain('Dot at bottom right, 4 bars');
  expect(element.querySelectorAll('.options app-figure')).toHaveLength(4);
});

test('an option without a picture leaves all four in words', async () => {
  const options = question.options.map((o, i) => (i === 2 ? { ...o, visual: null } : o));
  const element = await show(Question, { question: { ...question, options } });
  expect(element.querySelector('.options app-figure, .options .visually-hidden, .pictures')).toBeNull();
});

test('"Why the other options are wrong" shows each picture with its words', async () => {
  const explanation: Solved = {
    correct: false, chosen: 1, answer: 4, solution: 'Follow the dot.', trap: null, source: null,
    rationales: { 1: 'One.', 2: 'Two.', 3: 'Three.', 4: 'Four.' },
  };
  const items = [...(await show(Explanation, { question, explanation })).querySelectorAll('li')];
  expect(items.map((li) => drawn(li.querySelector('app-figure')!))).toEqual([pictures[2], pictures[1]]);
  expect(items.map((li) => li.querySelector('strong')!.textContent!.trim())).toEqual([bodies[2], bodies[1]]);
  expect(items.map((li) => li.querySelector('.visually-hidden'))).toEqual([null, null]);
});
