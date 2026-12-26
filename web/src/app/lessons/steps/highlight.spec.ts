import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { sentenceProves } from '../../../lessons/word-meaning/sentence-proves';
import { LessonFlow } from '../lesson-flow';
import { Highlight, type HighlightStep } from './highlight';

const terse = sentenceProves[0]!;
if (terse.kind !== 'highlight') throw new Error('not a puzzle with a text');
/** The right choice of its first question is no place, and its second one asks for a place again. */
const bus: HighlightStep = {
  prompt: 'Test two claims.',
  text: ['The bus should come at noon.', 'In fog, the driver slows down.'],
  asks: [
    {
      question: 'Which sentence shows that it will come at noon?',
      choices: [
        { at: 0, right: false, feedback: '“Should” is not “will”.' },
        { at: 1, right: false, feedback: 'This is about fog.' },
        { text: 'No sentence shows it', right: true, feedback: 'It is only expected.' },
      ],
    },
    {
      question: 'Which sentence shows that it may be late?',
      choices: [
        { at: 0, right: false, feedback: 'This is the plan.' },
        { at: 1, right: true, feedback: 'A slower bus needs more time.' },
        { text: 'No sentence shows it', right: false, feedback: 'Look again.' },
      ],
    },
    {
      question: 'Which sentence shows the plan?',
      choices: [
        { at: 0, right: true, feedback: 'It says when.' },
        { at: 1, right: false, feedback: 'This is about fog.' },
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

async function open(step: HighlightStep) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Highlight);
  fixture.componentRef.setInput('step', step);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const textOf = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
  const nameOf = (e: Element) => textOf(e).replace('Marked: ', '');
  const button = (name: string) => all('button').find((b) => nameOf(b) === name)!;
  return {
    element, all, button,
    press: async (name: string) => {
      button(name).focus();
      button(name).click();
      await fixture.whenStable();
    },
    /** All that Tab reaches, in the order of the document. */
    buttons: () => all('button').map(nameOf),
    text: () => textOf(element.querySelector('[role=group][aria-label=Text]')!),
    places: () => all('.place').map((place) => place.tagName),
    /** The places that look filled, as a screen reader hears them, and those with a dashed edge. */
    marks: () => ({
      marked: all('.place.marked').map(textOf),
      dashed: all('.place').filter((place) => getComputedStyle(place).borderTopStyle === 'dashed').map(textOf),
    }),
    card: () => textOf(element.querySelector('.card')!),
    reply: () => textOf(element.querySelector('[role=status]')!),
  };
}
const nothing = { marked: [], dashed: [] };

test('a place is tapped in the text, says why, and stays marked while the next part uses it', async () => {
  const page = await open(terse);
  const [first, second] = terse.asks as [HighlightStep['asks'][number], HighlightStep['asks'][number]];
  const [mayor, words, surprised] = ['The mayor’s', 'only two words long,', 'surprised the reporters.'] as const;
  const sentence = 'The mayor’s terse reply, only two words long, surprised the reporters.';
  expect([page.card(), page.text(), page.reply(), page.buttons()]).toEqual([first.question, sentence, '', [mayor, words, surprised]]);
  expect(page.marks()).toEqual(nothing);

  for (const [name, choice] of [[mayor, 0], [surprised, 2]] as const) {
    await page.press(name);
    expect(page.reply()).toBe(`✗ Not here. ${first.choices[choice]!.feedback}`);
    expect(page.marks()).toEqual({ marked: [], dashed: [name] });
    expect(page.buttons()).toEqual([mayor, words, surprised]);
    expect(document.activeElement).toBe(page.button(name));
  }
  for (const name of [words, mayor, surprised]) {
    await page.press(name); // after the right one, no place does anything
    expect(page.reply()).toBe(`✓ Here it is. ${first.choices[1]!.feedback}`);
    expect(page.marks()).toEqual({ marked: [`Marked: ${words}`], dashed: [] });
    expect(page.buttons()).toEqual([mayor, words, surprised, 'Next part']);
    expect(document.activeElement).toBe(page.button(name));
  }
  expect(page.all('.place').map((place) => place.getAttribute('aria-disabled'))).toEqual(['true', 'true', 'true']);
  expect(scrolled.at(-1)!.contains(page.button('Next part'))).toBe(true);

  await page.press('Next part');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
  expect([page.card(), page.reply(), page.buttons()]).toEqual([second.question, '', ['Angry', 'Short']]);
  expect(page.places()).toEqual(['SPAN', 'SPAN', 'SPAN']); // nothing to tap in the text now
  await page.press('Angry');
  expect(page.reply()).toBe(`✗ Not “Angry”. ${second.choices[0]!.feedback}`);
  await page.press('Short');
  expect(page.reply()).toBe(`✓ Short. ${second.choices[1]!.feedback}`);
  expect(page.marks()).toEqual({ marked: [`Marked: ${words}`], dashed: [] });
  expect(page.text()).toBe(sentence.replace(words, `Marked: ${words}`));
  expect(page.buttons()).toEqual(['Angry', 'Short', 'Continue']);
});

test('if the right choice is below the text nothing is marked, and a part that asks for a place begins clean', async () => {
  const page = await open(bus);
  const [plan, fog] = bus.text as [string, string];
  const none = 'No sentence shows it';
  expect(page.buttons()).toEqual([plan, fog, none]);
  await page.press(plan);
  expect(page.marks()).toEqual({ marked: [], dashed: [plan] });
  await page.press(none);
  expect(page.reply()).toBe(`✓ ${none}. It is only expected.`);
  expect(page.marks()).toEqual(nothing);
  await page.press('Next part');
  expect(page.marks()).toEqual(nothing);
  await page.press(plan);
  await page.press(none);
  expect(page.reply()).toBe(`✗ Not “${none}”. Look again.`);
  expect(page.marks()).toEqual(nothing);
  await page.press(fog);
  expect(page.marks()).toEqual({ marked: [`Marked: ${fog}`], dashed: [] });
  await page.press('Next part');
  expect([page.marks(), page.buttons()]).toEqual([nothing, [plan, fog]]);
});

test('a screen reader has one live region from the start, and hears the same reply again', async () => {
  const page = await open(terse);
  const region = page.element.querySelector('[role=status]')!;
  await page.press('The mayor’s');
  const first = region.querySelector('span');
  await page.press('The mayor’s');
  expect(region.querySelectorAll('span')).toHaveLength(1);
  expect(region.querySelector('span')).not.toBe(first);
  await page.press('only two words long,');
  await page.press('Next part');
  expect(page.all('[role=status], [role=alert], [aria-live]')).toEqual([region]);
});
