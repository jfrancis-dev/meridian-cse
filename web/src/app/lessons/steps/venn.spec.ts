import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { contents } from '../../../lessons/contents';
import { LessonFlow } from '../lesson-flow';
import { layouts, Venn, type VennStep } from './venn';

const step: VennStep = {
  prompt: 'Find the person.',
  facts: ['All guards are employees.', 'Some employees are members.'],
  drawing: 'inside',
  circles: ['Employees', 'Guards', 'Members'],
  someone: { text: 'An employee who is a member.', in: [0, 2] },
  places: ['Because one.', 'Because two.', 'Because three.', 'Because four.', 'Because five.'],
  conclusions: [
    { text: 'Some guards are members.', must: false, feedback: 'Maybe none.' },
    { text: 'Some members are employees.', must: true, feedback: 'Both places say so.' },
  ],
};
const [must, could] = ['Must be true', 'Could be false'] as const;

let scrolled: Element[];
beforeEach(() => {
  scrolled = [];
  // The test browser has no layout, and may not have this function.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});
afterEach(() => document.body.replaceChildren());

async function open(shown = step) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Venn);
  fixture.componentRef.setInput('step', shown);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const places = () => [...element.querySelectorAll<HTMLButtonElement>('.drawing button')];
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === name)!;
  const click = async (button: HTMLButtonElement) => {
    button.focus();
    button.click();
    await fixture.whenStable();
  };
  return {
    element, button, places,
    press: (name: string) => click(button(name)),
    /** Taps a place by its number. */
    tap: (number: number) => click(places()[number - 1]!),
    names: () => places().map((place) => place.getAttribute('aria-label')),
    card: () => element.querySelector('.card')?.textContent.trim(),
    reply: () => element.querySelector('[role=status]')!.textContent.trim(),
    /** The buttons that are no place. */
    buttons: () => [...element.querySelectorAll('button:not(.place)')].map((b) => b.textContent.trim()),
    disabled: (...buttons: HTMLButtonElement[]) => buttons.map((b) => b.getAttribute('aria-disabled')),
  };
}

test('a wrong place says why and leaves all usable, and only the last fitting one opens the conclusions', async () => {
  const page = await open();
  expect([page.reply(), page.buttons()]).toEqual(['', []]);
  await page.tap(1);
  expect(page.reply()).toBe('✗ Place 1 does not fit. Because one.');
  expect([page.buttons(), page.disabled(...page.places())]).toEqual([[], Array(5).fill('false')]);
  await page.tap(3);
  expect(page.reply()).toBe('✓ Place 3 fits. Because three. There is another place.');
  expect([page.buttons(), page.places().map((p) => p.textContent.trim())]).toEqual([[], ['1', '2', '3✓', '4', '5']]);
  await page.tap(4);
  expect(page.reply()).toBe('✗ Place 4 does not fit. Because four.');
  await page.tap(3); // it is found, so nothing happens
  expect(page.reply()).toBe('✗ Place 4 does not fit. Because four.');
  await page.tap(2);
  expect(page.reply()).toBe('✓ Place 2 fits. Because two.');
  expect([page.buttons(), page.disabled(...page.places())]).toEqual([['Test the conclusions'], Array(5).fill('true')]);
  for (const number of [1, 2]) await page.tap(number);
  expect(page.reply()).toBe('✓ Place 2 fits. Because two.');
});

test('a wrong answer says why and leaves both usable, and only the right one shows the way on', async () => {
  const page = await open();
  await page.tap(2);
  await page.tap(3);
  await page.press('Test the conclusions');
  expect(page.element.textContent).toContain('Conclusion 1 of 2');
  expect([page.card(), page.reply(), page.buttons()]).toEqual(['Some guards are members.', '', [must, could]]);
  expect(page.places().map((p) => p.textContent.trim())).toEqual(['1', '2✓', '3✓', '4', '5']); // the replies name them
  await page.press(must);
  expect([page.reply(), page.buttons()]).toEqual(['✗ Not “Must be true”. Maybe none.', [must, could]]);
  expect(page.disabled(page.button(must), page.button(could))).toEqual(['false', 'false']);
  await page.press(could);
  expect([page.reply(), page.buttons()]).toEqual(['✓ Could be false. Maybe none.', [must, could, 'Next conclusion']]);
  expect(page.disabled(page.button(must), page.button(could))).toEqual(['true', 'true']);
  await page.press(must);
  expect(page.reply()).toBe('✓ Could be false. Maybe none.');

  const next = page.button('Next conclusion');
  next.click();
  next.click();
  await vi.waitFor(() => expect(page.card()).toBe('Some members are employees.'));
  expect([page.reply(), page.buttons()]).toEqual(['', [must, could]]);
  await page.press(must);
  expect([page.reply(), page.buttons()]).toEqual(['✓ Must be true. Both places say so.', [must, could, 'Continue']]);
});

test('the focus stays on a place or an answer, and goes to the card with each new conclusion', async () => {
  const page = await open();
  const after = () => scrolled.at(-1)!;
  for (const number of [1, 2, 3]) {
    await page.tap(number);
    expect(document.activeElement).toBe(page.places()[number - 1]);
    expect(after().contains(page.element.querySelector('[role=status]'))).toBe(true);
  }
  expect(after().contains(page.button('Test the conclusions'))).toBe(true);
  await page.press('Test the conclusions');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
  for (const name of [must, could]) {
    await page.press(name);
    expect(document.activeElement).toBe(page.button(name));
  }
  expect(after().contains(page.button('Next conclusion'))).toBe(true);
  expect(scrolled).toHaveLength(5);
  await page.press('Next conclusion');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
});

test('a screen reader hears how the circles lie, where each place is and that it fits', async () => {
  const page = await open();
  expect(page.element.textContent).toContain('“Guards” is inside “Employees”. “Members” overlaps both.');
  expect(page.element.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  expect(page.element.querySelector('.drawing')!.getAttribute('role')).toBe('group');
  const names = [
    'Place 1: in Employees and Guards, not in Members',
    'Place 2: in Employees, Guards and Members',
    'Place 3: in Employees and Members, not in Guards',
    'Place 4: in Members, not in Employees or Guards',
    'Place 5: in Employees, not in Guards or Members',
  ];
  expect(page.names()).toEqual(names);
  await page.tap(3);
  await page.tap(4);
  expect(page.names()).toEqual(names.map((name, index) => (index === 2 ? `${name}, it fits` : name)));
});

test('circles that are apart are described so', async () => {
  const page = await open({ ...step, drawing: 'apart', circles: ['Left', 'Right', 'Third'], someone: { text: 'S', in: [1, 2] } });
  expect(page.element.textContent).toContain('“Left” and “Right” are apart. “Third” overlaps both.');
  expect(page.names()).toEqual([
    'Place 1: in Left, not in Right or Third', 'Place 2: in Left and Third, not in Right', 'Place 3: in Third, not in Left or Right',
    'Place 4: in Right and Third, not in Left', 'Place 5: in Right, not in Left or Third',
  ]);
});

test('one live region is there through both parts, and a second equal reply is a new element', async () => {
  const page = await open();
  const region = page.element.querySelector('[role=status]')!;
  const twice = async (act: () => Promise<void>) => {
    await act();
    const first = region.querySelector('span');
    await act();
    expect(region.querySelectorAll('span')).toHaveLength(1);
    expect(region.querySelector('span')).not.toBe(first);
  };
  await twice(() => page.tap(5));
  await page.tap(2);
  await page.tap(3);
  await page.press('Test the conclusions');
  await twice(() => page.press(must));
  expect([...page.element.querySelectorAll('[role=status], [role=alert], [aria-live]')]).toEqual([region]);
});

test.each(Object.entries(layouts))('in the drawing "%s" each place lies in the circles it names, clear of every line', (_, { circles, places }) => {
  for (const { x, y, in: inside } of places)
    for (const [index, { cx, cy, rx, ry }] of circles.entries()) {
      expect(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1).toBe(inside.includes(index));
      const line = Array.from({ length: 360 }, (_, i) => (i * Math.PI) / 180).map((a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const);
      // Of the button and of its edge, which is 3 lower.
      const away = line.flatMap(([left, top]) => [y, y + 3].map((middle) => Math.hypot(left - x, top - middle)));
      expect(Math.min(...away)).toBeGreaterThan(24 + 1.25 + 2); // its own radius, half a line, and some air
    }
});

/** What the approved specification says of each `venn` step: the places that fit, and which conclusions must be true. */
test.each([
  [0, [2, 3], [false, false, true]],
  [2, [2], [true, false, false]],
  [5, [4], [false, true, false]],
])('in step %i of "Draw it before you trust it" (from 0), every place and conclusion has its result', async (index, fitting, results) => {
  const shown = contents['draw-it'][index]!;
  if (shown.kind !== 'venn') throw new Error('not a venn step');
  const page = await open(shown);
  const order = [1, 2, 3, 4, 5].sort((a, b) => Number(fitting.includes(a)) - Number(fitting.includes(b))); // the wrong ones first
  for (const number of order) {
    await page.tap(number);
    const more = fitting.includes(number) && number !== fitting.at(-1) ? ' There is another place.' : '';
    const verdict = fitting.includes(number) ? `✓ Place ${number} fits.` : `✗ Place ${number} does not fit.`;
    expect(page.reply()).toBe(`${verdict} ${shown.places[number - 1]}${more}`);
  }
  await page.press('Test the conclusions');
  for (const [n, result] of results.entries()) {
    const { text, feedback } = shown.conclusions[n]!;
    expect(page.card()).toBe(text);
    const [right, wrong] = result ? [must, could] : [could, must];
    await page.press(wrong);
    expect(page.reply()).toBe(`✗ Not “${wrong}”. ${feedback}`);
    await page.press(right);
    expect(page.reply()).toBe(`✓ ${right}. ${feedback}`);
    if (n < 2) await page.press('Next conclusion');
  }
});
