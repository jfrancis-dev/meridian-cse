import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LessonFlow } from '../lesson-flow';
import { Argument, type ArgumentStep } from './argument';

const step: ArgumentStep = {
  prompt: 'Take each idea away.',
  reason: 'It rains.',
  conclusion: 'So take the bus.',
  ideas: [
    { text: 'The bus is dry.', opposite: 'The bus is not dry.', falls: true, feedback: 'Because one.' },
    { text: 'The bus is red.', opposite: 'The bus is not red.', falls: false, feedback: 'Because two.' },
  ],
};
const [stands, falls] = ['Yes, it stands', 'No, it falls'];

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
  const fixture = TestBed.createComponent(Argument);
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
    card: () => texts('.card'),
    reply: () => element.querySelector('[role=status]')!.textContent.trim(),
    conclusion: () => texts('.conclusion'),
    hasFallen: () => element.querySelector('.fallen') !== null,
    buttons: () => [...element.querySelectorAll('button')].map((b) => b.textContent.trim()),
  };
}

test('a wrong answer says why and leaves both usable, and the right one shows the fall and the way on', async () => {
  const page = await open();
  expect([page.card(), page.reply(), page.buttons()]).toEqual(['The bus is dry.', '', ['Make it false']]);
  expect(page.element.textContent).toContain('Idea 1 of 2');
  await page.press('Make it false');
  expect(page.card()).toBe('The bus is dry. Made false: The bus is not dry.');
  expect(page.buttons()).toEqual([stands, falls]);

  await page.press(stands);
  expect(page.reply()).toBe('✗ Not “Yes, it stands”. Because one.');
  expect(page.buttons()).toEqual([stands, falls]);
  expect([stands, falls].map((name) => page.button(name).getAttribute('aria-disabled'))).toEqual(['false', 'false']);
  expect([page.conclusion(), page.hasFallen()]).toEqual(['Conclusion So take the bus.', false]);

  await page.press(falls);
  expect(page.reply()).toBe('✓ No, it falls. Because one.');
  expect([page.conclusion(), page.hasFallen()]).toEqual(['Conclusion It falls So take the bus.', true]);
  expect(page.buttons()).toEqual([stands, falls, 'Next idea']);

  await page.press('Next idea');
  expect([page.card(), page.reply(), page.buttons()]).toEqual(['The bus is red.', '', ['Make it false']]);
  expect([page.conclusion(), page.hasFallen()]).toEqual(['Conclusion So take the bus.', false]);
  await page.press('Make it false');
  await page.press(stands);
  expect([page.conclusion(), page.hasFallen()]).toEqual(['Conclusion It stands So take the bus.', false]);
  expect(page.buttons()).toEqual([stands, falls, 'Continue']);
});

test('an idea that is judged ignores both answers, and two clicks on "Next idea" go one idea further', async () => {
  const page = await open();
  await page.press('Make it false');
  await page.press(falls);
  for (const name of [stands, falls]) {
    expect(page.button(name).getAttribute('aria-disabled')).toBe('true');
    await page.press(name);
    expect(page.reply()).toBe('✓ No, it falls. Because one.');
  }
  const next = page.button('Next idea');
  next.click();
  next.click();
  await vi.waitFor(() => expect(page.card()).toBe('The bus is red.'));
  expect(page.element.textContent).toContain('Idea 2 of 2');
});

test('the focus is on the card after a change of the idea, and stays on an answer', async () => {
  const page = await open();
  const card = () => page.element.querySelector('.card');
  await page.press('Make it false');
  expect(document.activeElement).toBe(card());
  for (const name of [stands, falls]) {
    await page.press(name);
    expect(document.activeElement).toBe(page.button(name));
  }
  expect(scrolled).toHaveLength(2);
  for (const element of scrolled) expect(element.contains(page.button('Next idea'))).toBe(true);
  await page.press('Next idea');
  expect(document.activeElement).toBe(card());
});

test('the only live region is there from the start, and a second equal reply is a new element', async () => {
  const page = await open();
  const region = page.element.querySelector('[role=status]')!;
  expect(page.element.querySelectorAll('[role=status], [role=alert], [aria-live]')).toHaveLength(1);
  await page.press('Make it false');
  await page.press(stands);
  const first = region.querySelector('span');
  await page.press(stands);
  expect(region.isConnected).toBe(true);
  expect(region.querySelectorAll('span')).toHaveLength(1);
  expect(region.querySelector('span')).not.toBe(first);
});
