import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { contents } from '../../../lessons/contents';
import { LessonFlow } from '../lesson-flow';
import { Switch, type SwitchStep } from './switch';

const step: SwitchStep = {
  prompt: 'Try the rule.',
  rule: 'If the siren is on, the gate is closed.',
  parts: [{ name: 'Siren', named: 'on', other: 'off' }, { name: 'Gate', named: 'closed', other: 'open' }],
  cases: ['Both.', 'Only the siren.', 'Only the gate.', 'Neither.'],
  sightings: [
    { text: 'The gate is closed.', part: 1, named: true, feedback: 'Two are left.' },
    { text: 'The siren is on.', part: 0, named: true, feedback: 'One is left.' },
  ],
};
const unknown = 'Can’t tell';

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
  const fixture = TestBed.createComponent(Switch);
  fixture.componentRef.setInput('step', shown);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const switches = () => [...element.querySelectorAll<HTMLButtonElement>('.switch')];
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === name)!;
  const click = async (button: HTMLButtonElement) => {
    button.focus();
    button.click();
    await fixture.whenStable();
  };
  const flip = (part: 0 | 1) => click(switches()[part]!);
  return {
    element, button, switches, flip,
    press: (name: string) => click(button(name)),
    /** Makes all four cases and goes on to the sightings. */
    test: async () => {
      for (const part of [0, 1, 0, 1] as const) await flip(part);
      await click(button('Test the rule'));
    },
    results: () => [...element.querySelectorAll('td:last-child')].map((cell) => cell.textContent),
    card: () => element.querySelector('.card')?.textContent.trim(),
    reply: () => element.querySelector('[role=status]')!.textContent.trim(),
    buttons: () => [...element.querySelectorAll('button')].map((b) => b.textContent.trim()),
    disabled: () => [...element.querySelectorAll('.answers button')].map((b) => b.getAttribute('aria-disabled')),
  };
}

test('each flip says if the rule allows the case, and only the fourth case opens the sightings', async () => {
  const page = await open();
  const says = (count: number) => expect(page.element.textContent).toContain(`${count} of 4 cases tried`);
  says(0); // the case she starts with has had no reply yet
  expect([page.reply(), page.buttons(), page.results()]).toEqual(['', ['Siren: off', 'Gate: open'], Array(4).fill('not tried')]);
  await page.flip(0);
  says(1);
  expect(page.reply()).toBe('✗ Forbidden. Only the siren.');
  expect([page.buttons(), page.results()]).toEqual([['Siren: on', 'Gate: open'], ['not tried', '✗ forbidden', 'not tried', 'not tried']]);
  await page.flip(1);
  expect(page.reply()).toBe('✓ Allowed. Both.');
  await page.flip(1); // a case tried twice: its reply again, and the count stays
  says(2);
  expect(page.reply()).toBe('✗ Forbidden. Only the siren.');
  await page.flip(1);
  await page.flip(0);
  says(3);
  expect(page.reply()).toBe('✓ Allowed. Only the gate.');
  expect(page.buttons()).toEqual(['Siren: off', 'Gate: closed']);
  await page.flip(1);
  says(4);
  expect(page.reply()).toBe('✓ Allowed. Neither.');
  expect(page.results()).toEqual(['✓ allowed', '✗ forbidden', '✓ allowed', '✓ allowed']);
  expect(page.buttons()).toEqual(['Siren: off', 'Gate: open', 'Test the rule']);

  await page.flip(0); // the switches still work
  says(4);
  expect([page.reply(), page.buttons()]).toEqual(['✗ Forbidden. Only the siren.', ['Siren: on', 'Gate: open', 'Test the rule']]);
});

test('a wrong answer says why and leaves all usable, and only the right one shows the way on', async () => {
  const page = await open();
  await page.test();
  const first = ['Siren: on', 'Siren: off', unknown];
  expect(page.element.textContent).toContain('Sighting 1 of 2');
  expect([page.card(), page.reply(), page.buttons()]).toEqual(['The gate is closed.', '', first]);
  expect(page.results()).toEqual(['✓ allowed', '✗ forbidden', '✓ allowed', '✓ allowed']); // the replies need them
  for (const name of first.slice(0, 2)) {
    await page.press(name);
    expect([page.reply(), page.buttons()]).toEqual([`✗ Not “${name}”. Two are left.`, first]);
    expect(page.disabled()).toEqual(Array(3).fill('false'));
  }
  await page.press(unknown);
  expect([page.reply(), page.buttons()]).toEqual(['✓ Can’t tell. Two are left.', [...first, 'Next sighting']]);
  expect(page.disabled()).toEqual(Array(3).fill('true'));
  await page.press('Siren: on');
  expect(page.reply()).toBe('✓ Can’t tell. Two are left.');

  const next = page.button('Next sighting');
  next.click();
  next.click();
  await vi.waitFor(() => expect(page.card()).toBe('The siren is on.'));
  const second = ['Gate: closed', 'Gate: open', unknown];
  expect([page.reply(), page.buttons()]).toEqual(['', second]);
  await page.press('Gate: closed');
  expect([page.reply(), page.buttons()]).toEqual(['✓ Gate: closed. One is left.', [...second, 'Continue']]);
});

test('the focus stays on a switch or an answer, and goes to the card with each new sighting', async () => {
  const page = await open();
  const after = () => scrolled.at(-1)!;
  for (const part of [0, 1, 0, 1] as const) {
    await page.flip(part);
    expect(document.activeElement).toBe(page.switches()[part]);
    expect(after().contains(page.element.querySelector('[role=status]'))).toBe(true);
  }
  expect(after().contains(page.button('Test the rule'))).toBe(true);
  await page.press('Test the rule');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
  for (const name of ['Siren: on', unknown]) {
    await page.press(name);
    expect(document.activeElement).toBe(page.button(name));
  }
  expect(after().contains(page.button('Next sighting'))).toBe(true);
  expect(scrolled).toHaveLength(6);
  await page.press('Next sighting');
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
});

test('a screen reader gets a table with column headers, and no knob', async () => {
  const page = await open();
  const cells = (row: Element) => [...row.children].map((cell) => cell.textContent);
  expect([...page.element.querySelectorAll('th')].map((th) => [th.textContent, th.scope])).toEqual([['Siren', 'col'], ['Gate', 'col'], ['Rule', 'col']]);
  expect([...page.element.querySelectorAll('tbody tr')].map(cells)).toEqual([
    ['on', 'closed', 'not tried'], ['on', 'open', 'not tried'], ['off', 'closed', 'not tried'], ['off', 'open', 'not tried'],
  ]);
  expect([...page.element.querySelectorAll('.track')].map((knob) => knob.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
});

test('one live region is there through both parts, and a second equal reply is a new element', async () => {
  const page = await open();
  const region = page.element.querySelector('[role=status]')!;
  const twice = async (act: () => Promise<void>, between = async () => {}) => {
    await act();
    const [first, words] = [region.querySelector('span'), page.reply()];
    await between();
    await act();
    expect(page.reply()).toBe(words);
    expect(region.querySelectorAll('span')).toHaveLength(1);
    expect(region.querySelector('span')).not.toBe(first);
  };
  await twice(() => page.flip(0), () => page.flip(0));
  await page.flip(0);
  await page.test();
  await twice(() => page.press('Siren: on'));
  expect([...page.element.querySelectorAll('[role=status], [role=alert], [aria-live]')]).toEqual([region]);
});

/** What the approved specification says of each `switch` step: the right answer to each sighting. */
test.each([
  [0, ['Gate: closed', unknown, 'Siren: off', unknown]],
  [2, [unknown, 'Tank: not empty', unknown]],
  [5, [unknown, 'Deposit: paid', 'Locker: no']],
])('in step %i of "Which way does “if” point?" (from 0), every case and sighting has its result', async (index, rights) => {
  const shown = contents['if-then'][index]!;
  if (shown.kind !== 'switch') throw new Error('not a switch step');
  const page = await open(shown);
  // Only the first, both, only the second, neither.
  for (const [part, made] of [[0, 1], [1, 0], [0, 2], [1, 3]] as const) {
    await page.flip(part);
    expect(page.reply()).toBe(`${made === 1 ? '✗ Forbidden.' : '✓ Allowed.'} ${shown.cases[made]}`);
  }
  await page.press('Test the rule');
  expect(shown.sightings).toHaveLength(rights.length);
  for (const [n, right] of rights.entries()) {
    const { text, feedback } = shown.sightings[n]!;
    expect(page.card()).toBe(text);
    expect(page.buttons()).toContain(right);
    for (const wrong of page.buttons().filter((name) => name !== right)) {
      await page.press(wrong);
      expect(page.reply()).toBe(`✗ Not “${wrong}”. ${feedback}`);
    }
    await page.press(right);
    expect(page.reply()).toBe(`✓ ${right}. ${feedback}`);
    if (n < rights.length - 1) await page.press('Next sighting');
  }
});
