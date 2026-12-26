import { TestBed } from '@angular/core/testing';
import type { PublicQuestion } from '../../../../shared/question';
import { Question } from './question';
import { parseRichText } from './rich-text';

const question: PublicQuestion = {
  id: 'q-1',
  version: 1,
  topic: 'logic',
  skill: 'logic.syllogism',
  stem: 'Which one follows?',
  stimulus: null,
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
};

/** Shows the question, and collects every choice that the parent hears. */
async function show(change: Partial<PublicQuestion> = {}, result: { chosen: number | null; answer: number } | null = null) {
  const fixture = TestBed.createComponent(Question);
  fixture.componentRef.setInput('question', { ...question, ...change });
  fixture.componentRef.setInput('result', result);
  const choices: (number | null)[] = [];
  fixture.componentInstance.chosen.subscribe((position) => choices.push(position));
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, choices, element, buttons: [...element.querySelectorAll('button')] };
}

const plain = (text: string) => ({ text, bold: false });
const bold = (text: string) => ({ text, bold: true });
const blank = { blank: true, bold: false };

test.each([
  ['One **two** three **four**', [plain('One '), bold('two'), plain(' three '), bold('four')]],
  ['Rice ___, fish ____ and ______.', [plain('Rice '), blank, plain(', fish '), blank, plain(' and '), blank, plain('.')]],
  ['Next: **E, E, ___**', [plain('Next: '), bold('E, E, '), { blank: true, bold: true }]],
  ['First.\n\nSecond.', [plain('First.\n\nSecond.')]],
  ['2 ** 3 and a_b__c', [plain('2 ** 3 and a_b__c')]],
  ['**a** then ** b', [bold('a'), plain(' then ** b')]],
  ['<b>x</b> &amp; y', [plain('<b>x</b> &amp; y')]],
  ['', []],
])('the parser splits %j', (text, segments) => {
  expect(parseRichText(text)).toEqual(segments);
});

test('stem and options show bold, blanks and line breaks without extra spaces', async () => {
  const { element, buttons } = await show({
    stem: 'Fill it in:\n\n**E, E, ___**.',
    options: question.options.map((o) => ({ ...o, body: `**${o.position}** apples` })),
  });
  expect(element.querySelector('.stem')!.textContent).toBe('Fill it in:\n\nE, E, blank.');
  expect(element.querySelector('.stem .bold')!.textContent).toBe('E, E, ');
  expect(buttons.map((b) => b.textContent!.trim())).toEqual(['3 apples', '1 apples', '4 apples', '2 apples']);
});

test('HTML in a text is shown as text', async () => {
  const stem = '<img src=x onerror=alert(1)> &amp; <b>bold</b>';
  const { element } = await show({ stem });
  expect(element.querySelector('.stem')!.textContent).toBe(stem);
  expect(element.querySelector('img, b')).toBeNull();
});

test('the stem names the group of options, and nothing is chosen at first', async () => {
  const { element, buttons } = await show();
  const group = element.querySelector('[role=group]')!;
  expect(element.querySelector(`[id="${group.getAttribute('aria-labelledby')}"]`)!.textContent).toBe(question.stem);
  expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false']);
  expect(buttons.map((b) => b.getAttribute('aria-disabled'))).toEqual(['false', 'false', 'false', 'false']);
});

test.each([[0, 0], [0, 1]])('two quick taps on options %i and %i make one choice', async (first, second) => {
  const { fixture, choices, buttons } = await show();
  buttons[first]!.click();
  buttons[second]!.click();
  await fixture.whenStable();
  buttons[second]!.click();
  expect(choices).toEqual([3]);
  expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
  expect(buttons.every((b) => b.getAttribute('aria-disabled') === 'true' && !b.disabled)).toBe(true);
});

test('in a mock another option can take the place of the first, but a result locks them all', async () => {
  const { fixture, choices, buttons } = await show();
  fixture.componentRef.setInput('changeable', true);
  for (const place of [0, 2, 2, 1]) {
    buttons[place]!.click();
    await fixture.whenStable();
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual([0, 1, 2, 3].map((i) => String(i === place)));
    expect(buttons.map((b) => b.getAttribute('aria-disabled'))).toEqual(Array(4).fill('false'));
  }
  expect(choices).toEqual([3, 4, 1]);
  fixture.componentRef.setInput('result', { chosen: 1, answer: 4 });
  await fixture.whenStable();
  buttons[0]!.click();
  expect(choices).toEqual([3, 4, 1]);
  expect(buttons.map((b) => b.getAttribute('aria-disabled'))).toEqual(Array(4).fill('true'));
});

test('a wrong answer marks both options in words, and more taps do nothing', async () => {
  const { choices, buttons } = await show({}, { chosen: 1, answer: 4 });
  buttons.forEach((b) => b.click());
  expect(choices).toEqual([]);
  expect(buttons.map((b) => b.querySelector('.verdict')?.textContent)).toEqual([
    undefined, '✗ Your answer', '✓ Correct answer', undefined,
  ]);
});

test('a right answer says so, and the result wins over an older choice', async () => {
  const { fixture, buttons } = await show({}, { chosen: 4, answer: 4 });
  fixture.componentRef.setInput('chosen', 1);
  await fixture.whenStable();
  expect(buttons.map((b) => b.querySelector('.verdict')?.textContent)).toEqual([
    undefined, undefined, '✓ Correct', undefined,
  ]);
  expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
});

test('a result without her choice locks the options and marks only the right one', async () => {
  const { choices, buttons } = await show({}, { chosen: null, answer: 4 });
  buttons.forEach((b) => b.click());
  expect(choices).toEqual([]);
  expect(buttons.map((b) => b.querySelector('.verdict')?.textContent)).toEqual([undefined, undefined, '✓ Correct answer', undefined]);
  expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(Array(4).fill('false'));
  expect(buttons.every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true);
});

test('after the parent moves on, the next question can be answered', async () => {
  const { fixture, choices, element, buttons } = await show();
  buttons[0]!.click();
  fixture.componentRef.setInput('question', { ...question, id: 'q-2', stem: 'And now?' });
  fixture.componentRef.setInput('chosen', null);
  await fixture.whenStable();
  const next = [...element.querySelectorAll('button')];
  expect(next.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false']);
  next[1]!.click();
  expect(choices).toEqual([3, 1]);
});

test('a passage shows its title and every paragraph in order', async () => {
  const { element } = await show({
    stimulus: { kind: 'passage', data: { title: 'The market', paragraphs: ['One.', 'Two.', 'Three.'] } },
  });
  const passage = element.querySelector('app-passage')!;
  expect(passage.querySelector('h2')!.textContent).toBe('The market');
  expect([...passage.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['One.', 'Two.', 'Three.']);
});

test('a passage starts open, and its button hides and shows the text', async () => {
  const data = { title: 'The market', paragraphs: ['One.', 'Two.'] };
  const { fixture, element } = await show({ stimulus: { kind: 'passage', data } });
  const passage = element.querySelector('app-passage')!;
  const button = passage.querySelector('button')!;
  for (const [open, name] of [[true, 'Hide passage'], [false, 'Show passage'], [true, 'Hide passage']] as const) {
    expect(button.textContent!.trim()).toBe(name);
    expect(button.getAttribute('aria-expanded')).toBe(String(open));
    expect(passage.classList.contains('closed')).toBe(!open);
    button.click();
    await fixture.whenStable();
  }
});

test('a table has a caption, headers for columns and rows, and numbers as the bank has them', async () => {
  const { element } = await show({
    stimulus: {
      kind: 'table',
      data: { caption: 'Trips', columns: ['Van', 'Year', 'Km', 'Start'], rows: [['A', 2024, '?', '6:00 AM'], ['B', 2025, 7.5, '7:00 AM']] },
    },
  });
  const texts = (selector: string) => [...element.querySelectorAll(selector)].map((e) => e.textContent);
  expect(texts('caption')).toEqual(['Trips']);
  expect(texts('thead th[scope=col]')).toEqual(['Van', 'Year', 'Km', 'Start']);
  expect(texts('tbody th[scope=row]')).toEqual(['A', 'B']);
  expect(texts('td')).toEqual(['2024', '?', '6:00 AM', '2025', '7.5', '7:00 AM']);
  // A missing number lines up with the numbers of its column.
  expect(texts('.number')).toEqual(['Year', 'Km', '2024', '?', '2025', '7.5']);
});

test('a video says that it cannot be shown, without options', async () => {
  const { element, buttons } = await show({ stimulus: { kind: 'video', data: {} } as unknown as PublicQuestion['stimulus'] });
  expect(element.textContent).toContain("This question can't be shown yet.");
  expect(buttons).toEqual([]);
});
