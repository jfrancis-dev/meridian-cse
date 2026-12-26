import { CdkDropList } from '@angular/cdk/drag-drop';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { LessonFlow } from '../lesson-flow';
import { Sorter, type SorterStep } from './sorter';

const conclusions: SorterStep = {
  prompt: 'Sort these.',
  buckets: ['Yes', 'Maybe', 'No'],
  items: [
    { text: 'First', bucket: 0, feedback: 'Because one.' },
    { text: 'Second', bucket: 2, feedback: 'Because two.' },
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

async function open(step = conclusions) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), LessonFlow] });
  const fixture = TestBed.createComponent(Sorter);
  fixture.componentRef.setInput('step', step);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await fixture.whenStable();
  const text = (selector: string) => element.querySelector(selector)?.textContent.trim();
  const press = async (name: string) => {
    [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === name)!.click();
    await fixture.whenStable();
  };
  /** As the CDK reports the end of a drag. `to` counts all lists; the first is the place of the card. */
  const drop = async (to: number, isPointerOverContainer = true) => {
    const lists = fixture.debugElement.queryAll(By.directive(CdkDropList));
    const [previousContainer, container] = [lists[0], lists[to]].map((list) => list!.injector.get(CdkDropList));
    lists[to]!.triggerEventHandler('cdkDropListDropped', { previousContainer, container, isPointerOverContainer });
    await fixture.whenStable();
  };
  return {
    element, press, drop,
    card: () => text('.card'),
    reply: () => text('[role=status]'),
    buckets: () => [...element.querySelectorAll('.bucket')].map((b) => [...b.querySelectorAll('li')].map((li) => li.textContent)),
    buttons: () => [...element.querySelectorAll('button')].map((b) => b.textContent.trim()),
    /** What came onto the screen with each reply. */
    shown: () => scrolled.map((e) => [!!e.querySelector('[role=status]'), e.querySelector('button')?.textContent.trim()]),
  };
}
afterEach(() => document.body.replaceChildren());

test('a wrong bucket says why and keeps the card, and the right one takes it', async () => {
  const page = await open();
  expect([page.card(), page.reply()]).toEqual(['First', '']);
  expect(page.element.textContent).toContain('Conclusion 1 of 2');
  await page.press('Maybe');
  expect(page.reply()).toBe('✗ Not “Maybe”. Because one.');
  expect([page.card(), page.buckets()]).toEqual(['First', [[], [], []]]);
  await page.press('Yes');
  expect(page.reply()).toBe('✓ Yes. Because one.');
  expect([page.card(), page.buckets()]).toEqual([undefined, [['First'], [], []]]);
  expect(page.buttons()).toEqual(['Yes', 'Maybe', 'No', 'Next conclusion']);

  // The buckets wait for "Next conclusion".
  await page.press('No');
  expect(page.reply()).toBe('✓ Yes. Because one.');
  await page.press('Next conclusion');
  expect([page.card(), page.reply()]).toEqual(['Second', '']);
  expect(document.activeElement).toBe(page.element.querySelector('.card'));
  await page.press('No');
  expect(page.buckets()).toEqual([['First'], [], ['Second']]);
  expect(page.buttons()).toEqual(['Yes', 'Maybe', 'No', 'Continue']);
  expect(scrolled).toHaveLength(3); // once for each reply
  expect(page.shown().at(-1)).toEqual([true, 'Continue']);
});

test('a step can name what she sorts', async () => {
  const page = await open({ ...conclusions, item: 'Pair' });
  expect(page.element.textContent).toContain('Pair 1 of 2');
  await page.press('Yes');
  expect(page.buttons().at(-1)).toBe('Next pair');
  await page.press('Next pair');
  expect(page.element.textContent).toContain('Pair 2 of 2');
  expect(page.element.textContent).not.toContain('onclusion');
});

test('a drop counts like a tap', async () => {
  const page = await open();
  const focused = document.activeElement;
  await page.drop(3);
  expect(page.reply()).toBe('✗ Not “No”. Because one.');
  await page.drop(1);
  expect([page.reply(), page.buckets()]).toEqual(['✓ Yes. Because one.', [['First'], [], []]]);
  expect(scrolled).toHaveLength(2);
  expect(page.shown()[1]).toEqual([true, 'Next conclusion']);
  expect(document.activeElement).toBe(focused);
});

test('a card let go outside a bucket, or at its own place, changes nothing', async () => {
  const page = await open();
  await page.drop(1, false);
  await page.drop(0);
  expect([page.card(), page.reply(), page.buckets()]).toEqual(['First', '', [[], [], []]]);
  expect(page.shown()).toEqual([]);
});

test('the only live region is there from the start, and a second equal reply is a new element', async () => {
  const page = await open();
  const region = page.element.querySelector('[role=status]');
  expect(page.element.querySelectorAll('[role=status], [role=alert], [aria-live]')).toHaveLength(1);
  await page.press('Maybe');
  const first = region!.querySelector('span');
  await page.press('Maybe');
  expect(region!.isConnected).toBe(true);
  expect(region!.querySelector('span')).not.toBe(first);
});
