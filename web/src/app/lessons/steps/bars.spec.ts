import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { contents } from '../../../lessons/contents';
import { LessonFlow } from '../lesson-flow';
import { Bars, type BarsStep } from './bars';

const puzzle = (slug: 'same-size-pieces' | 'what-is-left', step: number) => {
  const found = contents[slug][step]!;
  if (found.kind !== 'bars') throw new Error('not a puzzle with bars');
  return found;
};
/** 1/2 + 1/3: the first drawing, then its three questions. */
const fractions = puzzle('same-size-pieces', 0);

let scrolled: Element[];
beforeEach(() => {
  scrolled = [];
  // The test browser has no layout, and may not have this function.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});
afterEach(() => document.body.replaceChildren());

async function open(step: BarsStep = fractions) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Bars);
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
  return {
    element, all, button, press,
    texts: () => all('.panel app-room p').map(textOf),
    /** For each bar its width, then how much of each piece is filled, in rounded percent. */
    strips: () => all('.strip').map((strip) => [strip, ...all('.fill', strip)].map((e) => Math.round(parseFloat(e.style.width)))),
    card: () => textOf(element.querySelector('.card')!),
    reply: () => textOf(element.querySelector('[role=status]')!),
    buttons: () => all('button').map(textOf),
    disabled: () => all('.answers button').map((b) => b.getAttribute('aria-disabled')),
  };
}

test('each choice is drawn, one without a drawing brings back the first, and a right one stays for the next part', async () => {
  const page = await open();
  const first = [[100, 100, 0], [100, 100, 0, 0], [100, 100, 100, 0, 0, 0]];
  expect([page.texts(), page.strips()]).toEqual([['1/2', '1/3', '2/5'], first]);
  await page.press('Yes');
  expect(page.strips()).toEqual(first);
  await page.press('No');
  expect(page.strips()).toEqual(first);

  await page.press('Next part');
  expect(page.strips()).toEqual(first);
  await page.press('4 pieces');
  expect(page.texts()).toEqual(['1/2 = 2/4', '1/3', 'Total: ?']);
  expect(page.strips()).toEqual([[100, 100, 100, 0, 0], [100, 100, 33, 0, 0], [100, 0, 0, 0, 0]]); // 1/3 ends inside a piece
  await page.press('5 pieces');
  expect(page.strips().slice(0, 2)).toEqual([[100, 100, 100, 50, 0, 0], [100, 100, 67, 0, 0, 0]]);
  await page.press('6 pieces');
  const six = [[100, 100, 100, 100, 0, 0, 0], [100, 100, 100, 0, 0, 0, 0]];
  expect(page.strips().slice(0, 2)).toEqual(six);

  await page.press('Next part');
  await page.press('5/12');
  expect([page.texts()[2], page.strips()]).toEqual(['Total: ?', [...six, [100, 0, 0, 0, 0, 0, 0]]]);
  await page.press('5/6');
  expect([page.texts()[2], page.strips()]).toEqual(['Total: 5/6', [...six, [100, 100, 100, 100, 100, 100, 0]]]);
});

test('a wrong drawing goes away with a choice that has none', async () => {
  const [first, second] = [[{ text: 'A', size: 1, pieces: 2, filled: 1 }], [{ text: 'B', size: 1, pieces: 3, filled: 1 }]];
  const page = await open({
    prompt: 'P', bars: first,
    asks: [{
      question: 'Q',
      choices: [
        { text: 'Drawn', right: false, feedback: 'F', bars: second },
        { text: 'Not drawn', right: false, feedback: 'F' },
        { text: 'Right', right: true, feedback: 'F' },
      ],
    }],
  });
  await page.press('Drawn');
  expect(page.texts()).toEqual(['B']);
  await page.press('Not drawn');
  expect(page.texts()).toEqual(['A']);
});

test('the longest bar of the whole step sets the scale, an empty place keeps its room, and every text has room', async () => {
  const page = await open(puzzle('what-is-left', 5)); // 200, then 300, then 150
  expect(page.strips()).toEqual([[67, 100, 100], [0], [0]]);
  const rooms = page.all('.panel app-room').map((room) => page.all('[data-longest]', room).map((e) => e.dataset['longest']));
  expect(rooms).toEqual([['Start: ₱200'], ['After the rise: ?', 'After the rise: ₱300'], ['After the fall: ?', 'After the fall: ₱150']]);
  await page.press('₱300');
  await page.press('Next part');
  await page.press('₱150');
  expect(page.strips()).toEqual([[67, 100, 100], [100, 100, 0], [50, 100]]);
});

test('every choice says why, and only the right one shows the way on and ends the question', async () => {
  const page = await open();
  for (const [index, { question, choices }] of fractions.asks.entries()) {
    const isLast = index === fractions.asks.length - 1;
    const names = choices.map(({ text }) => text);
    expect(page.element.textContent).toContain(`Part ${index + 1} of 3`);
    expect([page.card(), page.reply(), page.buttons()]).toEqual([question, '', names]);
    for (const { text, feedback } of choices.filter(({ right }) => !right)) {
      await page.press(text);
      expect(page.reply()).toBe(`✗ Not “${text}”. ${feedback}`);
      expect([page.buttons(), new Set(page.disabled())]).toEqual([names, new Set(['false'])]);
    }
    const { text, feedback } = choices.find(({ right }) => right)!;
    await page.press(text);
    const drawn = page.strips();
    for (const name of [text, ...names]) {
      await page.press(name); // does nothing any more
      expect(page.reply()).toBe(`✓ ${text}. ${feedback}`);
    }
    expect(page.strips()).toEqual(drawn);
    expect([page.buttons(), new Set(page.disabled())]).toEqual([[...names, isLast ? 'Continue' : 'Next part'], new Set(['true'])]);
    if (isLast) break;
    const next = page.button('Next part');
    next.click();
    next.click();
    await vi.waitFor(() => expect(page.element.textContent).toContain(`Part ${index + 2} of 3`));
  }
});

test('the focus stays on a choice, whose reply comes into view, and goes to the card with each new part', async () => {
  const page = await open();
  for (const name of ['Yes', 'No']) {
    await page.press(name);
    expect(document.activeElement).toBe(page.button(name));
    expect(scrolled.at(-1)!.contains(page.element.querySelector('[role=status]'))).toBe(true);
  }
  expect(scrolled.at(-1)!.contains(page.button('Next part'))).toBe(true);
  await page.press('Next part');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
  expect(scrolled).toHaveLength(2);
});

test('a screen reader hears one live region, each reply again, and the drawing in words', async () => {
  const page = await open();
  const region = page.element.querySelector('[role=status]')!;
  const words = () => page.all('[role=group][aria-label=Drawing] .visually-hidden').map((e) => e.textContent);
  expect(words()).toEqual(['1 of 2 equal pieces filled', '1 of 3 equal pieces filled', '2 of 5 equal pieces filled']);
  expect(page.all('.strip').map((e) => e.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true']);
  await page.press('Yes');
  const first = region.querySelector('span');
  await page.press('Yes');
  expect(region.querySelectorAll('span')).toHaveLength(1);
  expect(region.querySelector('span')).not.toBe(first);
  await page.press('No');
  await page.press('Next part');
  await page.press('4 pieces');
  expect(words()).toEqual([
    '2 of 4 equal pieces filled', 'Cut into 4 equal pieces. The filled part ends inside a piece.', '0 of 4 equal pieces filled',
  ]);
  expect(page.all('[role=status], [role=alert], [aria-live]')).toEqual([region]);
});

test('a bar in one piece needs no words beside its text', async () => {
  const page = await open(puzzle('what-is-left', 0));
  expect(page.all('.panel .visually-hidden').map((e) => e.textContent)).toEqual(['4 of 4 equal pieces filled']);
});
