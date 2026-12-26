// The choice of minutes in the settings: which one is checked, what a tap sends, and what a failure leaves.
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DailyMinutes } from './daily-minutes';
import { DayPlan } from './day-plan';

const refused = () => Response.json({ error: 'invalid', requestId: 'r-1' }, { status: 400 });
const ok = () => new Response(null, { status: 204 });

let size: number;
/** What was sent to the server, and how often the plan was loaded. */
let sent: number[];
let loads: number;
/** Answers a change. */
let save: () => Response | Promise<Response>;
/** Answers a load of the plan. */
let load: () => Response | Promise<Response>;

beforeEach(() => {
  [size, sent, loads, save] = [20, [], 0, ok];
  load = () => Response.json({ open: null, due: 0, plan: { size, left: size, lessonDone: true } });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/today') return loads++, load();
    if (url !== '/api/me' || init?.method !== 'PATCH') throw new Error(`Not expected: ${url}`);
    sent.push((JSON.parse(init.body as string) as { dailyMinutes: number }).dailyMinutes);
    return save();
  });
});
afterEach(() => vi.unstubAllGlobals());

async function open() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(DailyMinutes);
  const codes: (string | null)[] = [];
  fixture.componentInstance.failed.subscribe((failure) => codes.push(failure?.requestId ?? null));
  const plan = TestBed.inject(DayPlan);
  plan.open();
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const radios = [...element.querySelectorAll<HTMLInputElement>('input[type=radio]')];
  return {
    element, codes, plan, close: () => fixture.destroy(),
    tap: (minutes: number) => radios.find((radio) => radio.value === String(minutes))!.click(),
    checked: () => radios.filter((radio) => radio.checked).map((radio) => Number(radio.value)),
    text: () => element.querySelector('app-room p')!.textContent,
  };
}
/** Changes wait for their answers, which the test gives. */
function hold() {
  const answers: ((response: Response) => void)[] = [];
  save = () => new Promise((resolve) => answers.push(resolve));
  return answers;
}
/** The time in which something wrong could still happen. */
const moment = () => new Promise((resolve) => setTimeout(resolve, 30));

test.each([[10, [15]], [20, [30]], [30, [45]], [13, []]])('a plan of %i questions checks %j', async (planned, checked) => {
  size = planned;
  const page = await open();
  await vi.waitFor(() => expect(page.plan.reply()).not.toBeNull());
  await moment();
  expect(page.checked()).toEqual(checked);
  expect([...page.element.querySelectorAll('legend, label')].map((e) => e.textContent!.trim())).toEqual(['Minutes a day', '15', '30', '45']);
  expect(page.text()).toBe('A change also counts for today, and what you have done still counts.');
  expect(sent).toEqual([]);
});

test('a tap saves at once, also a double one, and the choice is still there on the next visit', async () => {
  const page = await open();
  await vi.waitFor(() => expect(page.checked()).toEqual([30]));
  const answers = hold();
  page.tap(15);
  page.tap(15);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  expect([page.checked(), loads]).toEqual([[15], 1]);
  answers[0]!(ok());
  await vi.waitFor(() => expect(page.plan.minutes()).toBe(15));
  await moment();
  expect([page.checked(), sent, loads]).toEqual([[15], [15], 1]);
  // Today opens, and she is back before its reply. The old plan no longer counts.
  load = () => new Promise(() => {});
  page.plan.open();
  page.plan.close();
  expect(page.plan.minutes()).toBe(15);
});

test('without a plan nothing is checked, and a tap still saves', async () => {
  load = refused;
  const page = await open();
  await vi.waitFor(() => expect(page.plan.failure()).not.toBeNull());
  expect(page.checked()).toEqual([]);
  page.tap(45);
  await vi.waitFor(() => expect(page.plan.minutes()).toBe(45));
  await moment();
  expect([page.checked(), sent]).toEqual([[45], [45]]);
});

test('after a refused save the old value is checked again, with the reason in a room that was there before', async () => {
  const page = await open();
  await vi.waitFor(() => expect(page.checked()).toEqual([30]));
  const longest = [...page.element.querySelectorAll<HTMLElement>('.room > [data-longest]')].map((e) => e.dataset['longest']);
  const answers = hold();
  page.tap(45);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  await moment();
  expect(page.checked()).toEqual([45]);
  answers[0]!(refused());
  await vi.waitFor(() => expect(page.element.querySelector('app-room > [role=alert]')).not.toBeNull());
  expect(page.text()).toBe('Your choice was not saved. Try again in a minute.');
  expect(longest).toContain(page.text());
  expect([page.checked(), loads, page.codes]).toEqual([[30], 1, [null, 'r-1']]);
  // The next tap starts afresh.
  save = ok;
  page.tap(45);
  await vi.waitFor(() => expect(page.text()).toBe('A change also counts for today, and what you have done still counts.'));
  await vi.waitFor(() => expect(page.plan.minutes()).toBe(45));
  expect([sent, page.codes]).toEqual([[45, 45], [null, 'r-1', null]]);
});

test('of several quick choices the last one is saved, one after the other', async () => {
  const page = await open();
  await vi.waitFor(() => expect(page.checked()).toEqual([30]));
  const answers = hold();
  page.tap(15);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  page.tap(30);
  page.tap(45);
  await moment();
  expect([page.checked(), sent]).toEqual([[45], [15]]);
  answers[0]!(ok());
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  expect([page.checked(), loads]).toEqual([[45], 1]);
  answers[1]!(ok());
  await vi.waitFor(() => expect(page.plan.minutes()).toBe(45));
  await moment();
  expect([page.checked(), sent, loads]).toEqual([[45], [15, 45], 1]);
});

test('if only the first of two choices was saved, that one is checked', async () => {
  const page = await open();
  await vi.waitFor(() => expect(page.checked()).toEqual([30]));
  const answers = hold();
  page.tap(15);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  page.tap(45);
  answers[0]!(ok());
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  await moment();
  answers[1]!(refused());
  await vi.waitFor(() => expect(page.checked()).toEqual([15]));
  await moment();
  expect(page.checked()).toEqual([15]);
  expect(page.text()).toContain('Your choice was not saved.');
});

// Today may have asked for its plan before the choice arrived.
test.each<[string, () => Response, number]>([
  ['saved', ok, 2], ['refused', refused, 1],
])('a choice that is %s after she left asks for the plan only if there is a new one', async (_name, reply, count) => {
  const page = await open();
  await vi.waitFor(() => expect(page.checked()).toEqual([30]));
  const answers = hold();
  page.tap(15);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  page.close();
  answers[0]!(reply());
  await moment();
  expect([sent, loads, page.codes]).toEqual([[15], count, [null]]);
});
