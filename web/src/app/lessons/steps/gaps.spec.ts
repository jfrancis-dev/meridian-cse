import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { contents } from '../../../lessons/contents';
import { LessonFlow } from '../lesson-flow';
import { asksOf, Gaps } from './gaps';

const puzzle = (step: number) => {
  const found = contents['look-at-gaps'][step]!;
  if (found.kind !== 'gaps') throw new Error('not a puzzle with gaps');
  return found;
};
/** 4, 6, 10, 16, 24, and then 50, 41, 34, 29, 26. */
const [growing, falling] = [puzzle(0), puzzle(2)];

// The test browser has no layout, and may not have this function.
beforeEach(() => void (Element.prototype.scrollIntoView = () => {}));
afterEach(() => document.body.replaceChildren());

async function open(step = growing) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Gaps);
  fixture.componentRef.setInput('step', step);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const textOf = (e: Element) => e.textContent!.trim();
  const button = (name: string) => all('button').find((b) => textOf(b) === name)!;
  return {
    element, all, button,
    press: async (name: string) => {
      button(name).focus();
      button(name).click();
      await fixture.whenStable();
    },
    gaps: () => all('.gap').map(textOf),
    /** The height of each bar in rem. */
    heights: () => all('.size').map((e) => parseFloat(e.style.height)),
    hollow: () => all('.size').map((e) => e.classList.contains('hollow')),
    numbers: () => all('.number').map(textOf),
    words: () => textOf(element.querySelector('[role=group][aria-label=Drawing] .visually-hidden')!),
    reply: () => textOf(element.querySelector('[role=status]')!),
    buttons: () => all('button').map(textOf),
  };
}

test('each gap she chooses is drawn hollow, the right one is filled and stays, and then she finds the number', async () => {
  const page = await open();
  const known = ['+2', '+4', '+6', '+8'];
  const sizes = [0.625, 1.25, 1.875, 2.5]; // +16, the largest choice, has 5
  const last = () => [page.gaps()[4], page.heights()[4], page.hollow()[4]];
  expect([page.gaps(), page.heights()]).toEqual([[...known, '?'], [...sizes, 0]]);
  expect(page.numbers()).toEqual(['4', '6', '10', '16', '24', '?']);
  await page.press('+16');
  expect(last()).toEqual(['+16', 5, true]);
  await page.press('+8');
  expect(last()).toEqual(['+8', 2.5, true]);
  await page.press('+10');
  expect([page.gaps(), page.heights()]).toEqual([[...known, '+10'], [...sizes, 3.125]]);
  expect(page.hollow()).toEqual(Array(5).fill(false));

  await page.press('Next part');
  await page.press('32');
  expect([page.numbers()[5], ...last()]).toEqual(['?', '+10', 3.125, false]);
  await page.press('34');
  expect([page.numbers()[5], ...last()]).toEqual(['34', '+10', 3.125, false]);
});

test('gaps of falling numbers have a minus, and bars that go up by their size', async () => {
  const page = await open(falling);
  expect(page.gaps()).toEqual(['−9', '−7', '−5', '−3', '?']);
  expect(page.buttons()).toEqual(['−3', '−5', '−1']);
  await page.press('−1');
  expect(page.gaps()[4]).toBe('−1');
  expect(page.heights().map((height) => Math.round((height / 5) * 9))).toEqual([9, 7, 5, 3, 1]);
  await page.press('Next part');
  await page.press('25');
  expect(page.numbers()).toEqual(['50', '41', '34', '29', '26', '25']);
});

test.each([0, 2, 5])('in step %i (from 0), every choice says why, and only the right one shows the way on', async (index) => {
  const step = puzzle(index);
  const page = await open(step);
  for (const [n, { question, choices }] of asksOf(step).entries()) {
    const names = choices.map(({ text }) => text);
    expect(page.element.textContent).toContain(`Part ${n + 1} of 2`);
    expect([page.all('.card')[0]!.textContent!.trim(), page.reply(), page.buttons()]).toEqual([question, '', names]);
    for (const { text, feedback } of choices.filter(({ right }) => !right)) {
      await page.press(text);
      expect([page.reply(), page.buttons()]).toEqual([`✗ Not “${text}”. ${feedback}`, names]);
      expect(document.activeElement).toBe(page.button(text));
    }
    const { text, feedback } = choices.find(({ right }) => right)!;
    await page.press(text);
    const drawn = page.gaps();
    await page.press(names.find((name) => name !== text)!); // does nothing any more
    expect([page.reply(), page.gaps()]).toEqual([`✓ ${text}. ${feedback}`, drawn]);
    expect(page.buttons()).toEqual([...names, n === 0 ? 'Next part' : 'Continue']);
    if (n > 0) break;
    await page.press('Next part');
    expect(document.activeElement).toBe(page.all('.card')[0]);
  }
});

test('a screen reader hears one live region, each reply again, and what is known in words', async () => {
  const page = await open(falling);
  const region = page.element.querySelector('[role=status]')!;
  const known = 'Numbers: 50, 41, 34, 29, 26. Gaps: minus 9, minus 7, minus 5, minus 3';
  expect(page.words()).toBe(`${known}.`);
  expect(page.all('.drawing').map((e) => e.getAttribute('aria-hidden'))).toEqual(['true']);
  await page.press('−5');
  const first = region.querySelector('span');
  await page.press('−5');
  expect(region.querySelectorAll('span')).toHaveLength(1);
  expect(region.querySelector('span')).not.toBe(first);
  expect(page.words()).toBe(`${known}.`); // a wrong gap is not a fact
  await page.press('−1');
  expect(page.words()).toBe(`${known}, minus 1.`);
  await page.press('Next part');
  await page.press('25');
  expect(page.words()).toBe('Numbers: 50, 41, 34, 29, 26, 25. Gaps: minus 9, minus 7, minus 5, minus 3, minus 1.');
  expect(page.all('[role=status], [role=alert], [aria-live]')).toEqual([region]);
});

test('growing numbers have gaps with a plus, also in words', async () => {
  const page = await open();
  expect(page.words()).toBe('Numbers: 4, 6, 10, 16, 24. Gaps: plus 2, plus 4, plus 6, plus 8.');
});
