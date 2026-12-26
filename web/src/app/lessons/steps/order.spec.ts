import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { contents } from '../../../lessons/contents';
import { LessonFlow } from '../lesson-flow';
import { Order, type OrderStep } from './order';

const puzzle = (slug: 'beside-its-word' | 'who-is-she') => {
  const found = contents[slug][0]!;
  if (found.kind !== 'order') throw new Error('not a puzzle with an order');
  return found;
};
const [table, umbrella] = [puzzle('beside-its-word'), puzzle('who-is-she')];
/** Lesson 23 comes later. It shows now that its puzzle needs no new code. */
const queue: OrderStep = {
  prompt: 'Four people stand in line. The front is on the left.',
  given: ['Ben is right behind Ana.', 'Cora is not last.', 'Dan is first.'],
  line: ['?', '?', '?', '?'],
  asks: [
    {
      question: 'Which clue fixes a place at once?',
      choices: [
        { text: 'Clue 1', right: false, feedback: 'F' },
        { text: 'Clue 2', right: false, feedback: 'F' },
        { text: 'Clue 3', right: true, feedback: 'F', line: ['Dan', '?', '?', '?'] },
      ],
    },
    {
      question: 'Who is last?',
      choices: [
        { text: 'Ana', right: false, feedback: 'F', line: ['Dan', '?', '?', 'Ana'] },
        { text: 'Ben', right: true, feedback: 'F', line: ['Dan', '?', '?', 'Ben'] },
        { text: 'Cora', right: false, feedback: 'F', line: ['Dan', '?', '?', 'Cora'] },
      ],
    },
    {
      question: 'Who is third?',
      choices: [
        { text: 'Ana', right: true, feedback: 'F', line: ['Dan', 'Cora', 'Ana', 'Ben'] },
        { text: 'Cora', right: false, feedback: 'F' },
      ],
    },
  ],
};

let scrolled: Element[];
beforeEach(() => {
  scrolled = [];
  // The test browser has no layout, and may not have this function.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});
afterEach(() => document.body.replaceChildren());

async function open(step: OrderStep) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Order);
  fixture.componentRef.setInput('step', step);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const all = (selector: string, root: Element = element) => [...root.querySelectorAll<HTMLElement>(selector)];
  const textOf = (e: Element) => e.textContent!.trim();
  const button = (name: string) => all('button').find((b) => textOf(b) === name)!;
  const press = async (name: string) => {
    button(name).focus();
    button(name).click();
    await fixture.whenStable();
  };
  const seen = () => all('.line').filter((line) => getComputedStyle(line).visibility !== 'hidden');
  return {
    element, all, button, press,
    given: () => all('.given').map(textOf),
    /** The one line that she sees. */
    line: () => {
      expect(seen()).toHaveLength(1);
      return all('.box', seen()[0]).map(textOf);
    },
    dashed: () => all('.box', seen()[0]).map((box) => getComputedStyle(box).borderTopStyle === 'dashed'),
    /** Every line of the row, seen or not, which all keep its room. */
    room: () => all('.room[aria-hidden=true] > .line').map((line) => all('.box', line).map(textOf).join(' ')),
    words: () => textOf(element.querySelector('[role=group][aria-label=Drawing] .visually-hidden')!),
    card: () => textOf(element.querySelector('.card')!),
    reply: () => textOf(element.querySelector('[role=status]')!),
    buttons: () => all('button').map(textOf),
  };
}
const said = (line: string[]) => `In order: ${line.map((part) => (part === '?' ? 'open' : part.replace(/,$/, ''))).join(', ')}.`;

test.each([['four sentences', umbrella], ['the parts of a sentence', table], ['people in a line', queue]] as const)(
  'with %s, every choice says why and is drawn: dashed if wrong, and a right one stays for the next part',
  async (_name, step: OrderStep) => {
    const page = await open(step);
    const given = (step.given ?? []).map((text, index) => `(${index + 1}) ${text}`);
    let before = step.line;
    expect(page.dashed()).toEqual(before.map((part) => part === '?'));
    for (const [index, { question, choices }] of step.asks.entries()) {
      const names = choices.map(({ text }) => text);
      expect(page.element.textContent).toContain(`Part ${index + 1} of ${step.asks.length}`);
      expect([page.card(), page.reply(), page.buttons(), page.line()]).toEqual([question, '', names, before]);
      for (const { text, feedback, line = before } of choices.filter(({ right }) => !right)) {
        await page.press(text);
        expect(page.reply()).toBe(`✗ Not “${text}”. ${feedback}`);
        expect([page.line(), page.words(), page.buttons()]).toEqual([line, said(line), names]);
        expect(page.dashed()).toEqual(line.map(() => true));
        expect(document.activeElement).toBe(page.button(text));
      }
      const { text, feedback, line = before } = choices.find(({ right }) => right)!;
      for (const name of [text, ...names]) {
        await page.press(name); // after the right one, no choice does anything
        expect(page.reply()).toBe(`✓ ${text}. ${feedback}`);
        expect([page.line(), page.words()]).toEqual([line, said(line)]);
        expect(page.dashed()).toEqual(line.map((part) => part === '?'));
      }
      expect(scrolled.at(-1)!.contains(page.button(page.buttons().at(-1)!))).toBe(true);
      expect(page.given()).toEqual(given);
      before = line;
      if (index === step.asks.length - 1) break;
      await page.press('Next part');
      expect(document.activeElement).toBe(page.element.querySelector('.card'));
    }
    expect(page.buttons().at(-1)).toBe('Continue');
    expect(before).not.toContain('?');
  },
);

test('every different line of the step keeps its room, once', async () => {
  expect((await open(table)).room()).toEqual([
    'Nina sold a table to a man with three legs',
    'With three legs, Nina sold a table to a man',
    'Nina sold a table with three legs to a man',
  ]);
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  expect((await open(umbrella)).room()).toEqual([
    '? ? ? ?', '1 ? ? ?', '2 ? ? ?', '3 ? ? ?', '4 ? ? ?', '2 1 ? ?', '2 3 ? ?', '2 4 ? ?', '2 1 3 ?', '2 1 4 3',
  ]);
});

test('a screen reader hears one live region, each reply again, and the row in words without its commas', async () => {
  const page = await open(table);
  const region = page.element.querySelector('[role=status]')!;
  expect(page.words()).toBe('In order: Nina sold, a table, to a man, with three legs.');
  expect(page.all('.box').every((box) => box.closest('[aria-hidden=true]'))).toBe(true);
  await page.press('The table');
  const first = region.querySelector('span');
  await page.press('The table');
  expect(region.querySelectorAll('span')).toHaveLength(1);
  expect(region.querySelector('span')).not.toBe(first);
  await page.press('The man');
  await page.press('Next part');
  await page.press('At the start');
  expect(page.words()).toBe('In order: With three legs, Nina sold, a table, to a man.');
  expect(page.all('[role=status], [role=alert], [aria-live]')).toEqual([region]);
});
