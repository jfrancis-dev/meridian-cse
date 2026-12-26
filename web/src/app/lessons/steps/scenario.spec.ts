import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { martialLaw } from '../../../lessons/constitution/martial-law';
import { LessonFlow } from '../lesson-flow';
import { Scenario, type ScenarioStep } from './scenario';

/** An earthquake, then a rebellion, then 90 days: three questions with two changes. */
const powers = martialLaw[2]!;
if (powers.kind !== 'scenario') throw new Error('not a case');

let scrolled: Element[];
beforeEach(() => {
  scrolled = [];
  // The test browser has no layout, and may not have this function.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});
afterEach(() => document.body.replaceChildren());

async function open(step: ScenarioStep) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Scenario);
  fixture.componentRef.setInput('step', step);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const all = (selector: string, root: Element = element) => [...root.querySelectorAll<HTMLElement>(selector)];
  const textOf = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
  const button = (name: string) => all('button').find((b) => textOf(b) === name)!;
  return {
    element, all, button,
    press: async (name: string) => {
      button(name).focus();
      button(name).click();
      await fixture.whenStable();
    },
    facts: () => all('[role=group][aria-label="The case"] .fact').map(textOf),
    /** The facts with the line at their start. */
    marked: () => all('.changed').map(textOf),
    rooms: () => all('.panel app-room').map((room) => all('.bold[data-longest]', room).map((e) => e.dataset['longest'])),
    card: () => textOf(element.querySelector('.card')!),
    reply: () => textOf(element.querySelector('[role=status]')!),
    buttons: () => all('button').map(textOf),
  };
}

const quake = 'What happened: A strong earthquake hit two towns';
const rebels = 'Armed rebels took two towns';
const people = 'People: In danger';
const sixty = 'Plan: Martial law for 60 days';
const ninety = 'Plan (changed): Martial law for 90 days';

test('a fact changes when its question begins, says so until the next one, and stays changed', async () => {
  const page = await open(powers);
  const rooms = [[quake, `What happened (changed): ${rebels}`, `What happened: ${rebels}`], [people], [sixty, ninety]];
  const sees = (facts: string[], marked: string[]) => expect([page.facts(), page.marked(), page.rooms()]).toEqual([facts, marked, rooms]);
  const first = [quake, people, sixty];
  sees(first, []);
  await page.press('Yes');
  sees(first, []);
  await page.press('No'); // the right one: the case still waits for "Next part"
  sees(first, []);

  await page.press('Next part');
  const second = [`What happened (changed): ${rebels}`, people, sixty];
  sees(second, [second[0]!]);
  await page.press('No');
  await page.press('Yes');
  sees(second, [second[0]!]);

  await page.press('Next part');
  const third = [`What happened: ${rebels}`, people, ninety];
  sees(third, [ninety]);
  await page.press('Yes');
  await page.press('No');
  sees(third, [ninety]);
});

test('a question without a change shows the case as it is, and no fact says that it changed', async () => {
  const choices = [{ text: 'A', right: true, feedback: 'F' }, { text: 'B', right: false, feedback: 'F' }];
  const page = await open({
    prompt: 'P', facts: [{ name: 'One', text: 'old' }, { name: 'Two', text: 'same' }],
    asks: [{ question: 'Q1', choices }, { question: 'Q2', change: { fact: 0, text: 'new' }, choices }, { question: 'Q3', choices }],
  });
  for (const [index, facts] of [['One: old', 'Two: same'], ['One (changed): new', 'Two: same'], ['One: new', 'Two: same']].entries()) {
    expect(page.facts()).toEqual(facts);
    expect(page.marked()).toEqual(index === 1 ? [facts[0]] : []);
    await page.press('A');
    if (index < 2) await page.press('Next part');
  }
});

test('every choice says why, only the right one shows the way on, and the focus is never lost', async () => {
  const page = await open(powers);
  for (const [index, { question, choices }] of powers.asks.entries()) {
    const names = choices.map(({ text }) => text);
    expect([page.card(), page.reply(), page.buttons()]).toEqual([question, '', names]);
    if (index > 0) expect(document.activeElement).toBe(page.element.querySelector('.card'));
    const right = choices.find((choice) => choice.right)!;
    for (const { text, feedback } of [...choices.filter((choice) => !choice.right), right]) {
      await page.press(text);
      expect(page.reply()).toBe(text === right.text ? `✓ ${text}. ${feedback}` : `✗ Not “${text}”. ${feedback}`);
      expect(document.activeElement).toBe(page.button(text));
      expect(page.buttons().slice(2)).toEqual(text === right.text ? [index < 2 ? 'Next part' : 'Continue'] : []);
      expect(scrolled.at(-1)!.contains(page.element.querySelector('[role=status]'))).toBe(true);
    }
    for (const name of names) await page.press(name); // does nothing any more
    expect(page.reply()).toBe(`✓ ${right.text}. ${right.feedback}`);
    if (index < 2) await page.press('Next part');
  }
});

test('a screen reader has one live region from the start, hears the same reply again, and reads the facts as text', async () => {
  const page = await open(powers);
  const region = page.element.querySelector('[role=status]')!;
  await page.press('Yes');
  const first = region.querySelector('span');
  await page.press('Yes');
  expect(region.querySelectorAll('span')).toHaveLength(1);
  expect(region.querySelector('span')).not.toBe(first);
  await page.press('No');
  await page.press('Next part');
  expect(page.all('[role=status], [role=alert], [aria-live]')).toEqual([region]);
  const group = page.element.querySelector('[role=group][aria-label="The case"]')!;
  expect(page.all('button, a, [tabindex]', group)).toEqual([]);
  expect(page.all('[data-longest]', group).every((room) => room.getAttribute('aria-hidden') === 'true')).toBe(true);
});
