import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LessonFlow } from '../lesson-flow';
import { Relation, type RelationStep } from './relation';

const step: RelationStep = {
  prompt: 'Find the sentence.',
  pair: 'BAKER : FLOUR',
  sentences: [
    { text: 'A baker uses flour.', exact: false, feedback: 'Too loose.' },
    { text: 'A baker makes things out of flour.', exact: true, feedback: 'Flour is the material.' },
  ],
  pairs: [
    { text: 'barber : scissors', sentence: 'A barber makes things out of scissors.', fits: false, feedback: 'Because one.' },
    { text: 'potter : clay', sentence: 'A potter makes things out of clay.', fits: true, feedback: 'Because two.' },
  ],
};
const [loose, exact] = step.sentences.map(({ text }) => text) as [string, string];
const [fits, not] = ['It fits', 'It does not fit'] as const;

let scrolled: Element[];
beforeEach(() => {
  scrolled = [];
  // The test browser has no layout, and may not have this function.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});
afterEach(() => document.body.replaceChildren());

async function open() {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Relation);
  fixture.componentRef.setInput('step', step);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  /** The texts of its paragraphs and headings, one after the other. */
  const texts = (selector: string) =>
    [...element.querySelectorAll(`${selector} :is(h2, p)`)].map((e) => e.textContent.trim()).join(' ');
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === name)!;
  const press = async (name: string) => {
    button(name).focus();
    button(name).click();
    await fixture.whenStable();
  };
  return {
    element, button, press,
    given: () => texts('.panel'),
    card: () => texts('.card'),
    reply: () => element.querySelector('[role=status]')!.textContent.trim(),
    buttons: () => [...element.querySelectorAll('button')].map((b) => b.textContent.trim()),
    disabled: (...names: string[]) => names.map((name) => button(name).getAttribute('aria-disabled')),
  };
}

test('a wrong sentence says why and leaves all usable, and the exact one opens the pairs and stays in view', async () => {
  const page = await open();
  expect([page.given(), page.reply(), page.buttons()]).toEqual(['Given pair BAKER : FLOUR', '', [loose, exact]]);
  await page.press(loose);
  expect(page.reply()).toBe('✗ Not “A baker uses flour.” Too loose.');
  expect([page.buttons(), page.disabled(loose, exact)]).toEqual([[loose, exact], ['false', 'false']]);
  await page.press(exact);
  expect(page.reply()).toBe('✓ “A baker makes things out of flour.” Flour is the material.');
  expect([page.buttons(), page.given()]).toEqual([[loose, exact, 'Test the pairs'], 'Given pair BAKER : FLOUR']);

  await page.press('Test the pairs');
  for (const number of [1, 2]) {
    expect(page.element.textContent).toContain(`Pair ${number} of 2`);
    expect(page.given()).toBe(`Given pair BAKER : FLOUR Your sentence ${exact}`);
    if (number === 1) {
      await page.press(not);
      await page.press('Next pair');
    }
  }
});

test('a wrong answer says why and leaves both usable, and only the right one shows the way on', async () => {
  const page = await open();
  await page.press(exact);
  await page.press('Test the pairs');
  expect(page.card()).toBe('barber : scissors With this pair: A barber makes things out of scissors.');
  expect([page.reply(), page.buttons()]).toEqual(['', [fits, not]]);
  await page.press(fits);
  expect(page.reply()).toBe('✗ Not “It fits”. Because one.');
  expect([page.buttons(), page.disabled(fits, not)]).toEqual([[fits, not], ['false', 'false']]);
  await page.press(not);
  expect([page.reply(), page.buttons()]).toEqual(['✓ It does not fit. Because one.', [fits, not, 'Next pair']]);

  await page.press('Next pair');
  expect(page.card()).toBe('potter : clay With this pair: A potter makes things out of clay.');
  expect([page.reply(), page.buttons(), page.disabled(fits, not)]).toEqual(['', [fits, not], ['false', 'false']]);
  await page.press(fits);
  expect([page.reply(), page.buttons()]).toEqual(['✓ It fits. Because two.', [fits, not, 'Continue']]);
});

test('a disabled sentence or answer does nothing, and two clicks on "Next pair" go one pair further', async () => {
  const page = await open();
  await page.press(exact);
  expect(page.disabled(loose, exact)).toEqual(['true', 'true']);
  for (const name of [loose, exact]) {
    await page.press(name);
    expect(page.reply()).toBe('✓ “A baker makes things out of flour.” Flour is the material.');
  }
  await page.press('Test the pairs');
  await page.press(not);
  expect(page.disabled(fits, not)).toEqual(['true', 'true']);
  for (const name of [fits, not]) {
    await page.press(name);
    expect(page.reply()).toBe('✓ It does not fit. Because one.');
  }
  const next = page.button('Next pair');
  next.click();
  next.click();
  await vi.waitFor(() => expect(page.card()).toContain('potter : clay'));
  expect(page.element.textContent).toContain('Pair 2 of 2');
});

test('the focus goes to the card with each new pair, and stays on a sentence or an answer', async () => {
  const page = await open();
  const staysOn = async (name: string) => {
    await page.press(name);
    expect(document.activeElement).toBe(page.button(name));
    expect(scrolled.at(-1)!.contains(page.element.querySelector('[role=status]'))).toBe(true);
  };
  await staysOn(loose);
  await staysOn(exact);
  expect(scrolled.at(-1)!.contains(page.button('Test the pairs'))).toBe(true);
  await page.press('Test the pairs');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
  await staysOn(fits);
  await staysOn(not);
  expect(scrolled.at(-1)!.contains(page.button('Next pair'))).toBe(true);
  expect(scrolled).toHaveLength(4);
  await page.press('Next pair');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
});

test('one live region is there through both parts, and a second equal reply is a new element', async () => {
  const page = await open();
  const region = page.element.querySelector('[role=status]')!;
  const twice = async (name: string) => {
    await page.press(name);
    const first = region.querySelector('span');
    await page.press(name);
    expect(region.querySelectorAll('span')).toHaveLength(1);
    expect(region.querySelector('span')).not.toBe(first);
  };
  await twice(loose);
  await page.press(exact);
  await page.press('Test the pairs');
  await twice(fits);
  expect([...page.element.querySelectorAll('[role=status], [role=alert], [aria-live]')]).toEqual([region]);
});
