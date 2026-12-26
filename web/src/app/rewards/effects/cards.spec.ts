import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { MistakeCard } from '../../../../../shared/mistakes';
import { routes } from '../../app.routes';
import { Session } from '../../session';
import { effects } from './effects';

const card = (n: number, change: Partial<MistakeCard> = {}): MistakeCard => ({
  questionId: `q-${n}`, topic: { id: 'logic', name: 'Logic' }, skill: { id: 'logic-x', name: 'Assumptions' }, stem: `Stem ${n}`,
  state: 'mastered', streak: 4, dueOn: null, due: false, timesMissed: 1, reason: null, note: null, notice: null, ...change,
});
let reply: () => Response;
let asked: string[];

beforeEach(() => {
  localStorage.clear();
  asked = [];
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding()), ...effects] });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    asked.push(url);
    return reply();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();
async function open(url: string) {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const status = () => text(element.querySelector('main > [role=status]'));
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  return { element, status, button };
}
const listOf = (...mistakes: MistakeCard[]) => () => Response.json({ due: 0, topics: [], mistakes });

test('"My cards" shows every gold card and only those, the rarest first, and counts the others', async () => {
  const learning = (n: number, streak: number) => card(n, { state: 'learning', streak });
  reply = listOf(
    card(1), learning(2, 0), card(3, { timesMissed: 5 }), learning(4, 0), card(5, { timesMissed: 2, notice: 'withdrawn' }), learning(6, 1),
    card(7, { state: 'retired', streak: 2 }), learning(8, 2), card(9), learning(10, 0), learning(11, 1), card(12, { timesMissed: 3 }),
  );
  const page = await open('/cards');
  await vi.waitFor(() => expect(page.status()).toBe('New 3 · Cracked 2 · Cracked twice 1 · Nearly broken 0'));
  expect(asked).toEqual(['/api/mistakes']);
  const links = [...page.element.querySelectorAll('li a')];
  expect(links.map((a) => [a.getAttribute('href'), a.className, text(a)])).toEqual([
    ['/mistakes/q-3', 'rare-3', 'Logic · AssumptionsStem 3★★★ Missed 5 times'],
    ['/mistakes/q-12', 'rare-3', 'Logic · AssumptionsStem 12★★★ Missed 3 times'],
    ['/mistakes/q-5', 'rare-2', 'Logic · AssumptionsStem 5★★ Missed 2 times'],
    ['/mistakes/q-1', 'rare-1', 'Logic · AssumptionsStem 1★ Missed 1 time'],
    ['/mistakes/q-9', 'rare-1', 'Logic · AssumptionsStem 9★ Missed 1 time'],
  ]);
  expect(page.element.textContent).not.toContain('will appear here');
});

test('without a gold card it says how to get one', async () => {
  reply = listOf(card(1, { state: 'learning', streak: 3 }));
  const page = await open('/cards');
  await vi.waitFor(() => expect(page.status()).toBe('New 0 · Cracked 0 · Cracked twice 0 · Nearly broken 1'));
  expect(page.element.textContent).toContain(
    'Your gold cards will appear here. A card turns gold after 4 correct reviews in a row.',
  );
  expect(page.element.querySelectorAll('li')).toHaveLength(0);
});

test('without a gold card, also while it loads, there is the drawing of a whole card, never a gold one', async () => {
  let answer!: () => void;
  const loaded = new Promise<void>((resolve) => (answer = resolve));
  const answers = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/mistakes') await loaded;
    return answers(url);
  });
  reply = listOf(card(1, { state: 'learning' }));
  const page = await open('/cards');
  const drawings = (selector: string) => page.element.querySelectorAll(selector).length;
  expect([drawings('.picture svg'), drawings('svg .gold')]).toEqual([1, 0]);
  answer();
  await vi.waitFor(() => expect(page.element.textContent).toContain('will appear here'));
  expect([drawings('.picture svg'), drawings('svg .gold')]).toEqual([1, 0]);
});

test('each gold card has the gold drawing', async () => {
  reply = listOf(card(1), card(2));
  const page = await open('/cards');
  await vi.waitFor(() => expect(page.element.querySelectorAll('li svg .gold')).toHaveLength(2));
  expect(page.element.querySelector('.picture')).toBeNull();
});

test('if it fails, it says so, and "Try again" loads the cards', async () => {
  reply = () => Response.json({ error: 'unavailable', requestId: 'r-1' }, { status: 503 });
  vi.useFakeTimers();
  const page = await open('/cards');
  expect(page.status()).toBe('Getting things ready…');
  await vi.advanceTimersByTimeAsync(1100);
  expect(page.element.querySelector('[role=alert]')).not.toBeNull();
  expect(page.element.textContent).toContain('r-1');
  expect(page.status()).toBe('');
  reply = listOf(card(1));
  page.button('Try again')!.click();
  expect(document.activeElement).toBe(page.element.querySelector('h1'));
  await vi.advanceTimersByTimeAsync(100);
  expect(page.element.querySelector('[role=alert]')).toBeNull();
  expect(page.element.querySelectorAll('li')).toHaveLength(1);
});

test('the link on Today is a tile', async () => {
  await TestBed.inject(Session).load();
  const page = await open('/');
  expect(text(page.element.querySelector('a.tile[href="/cards"]'))).toBe('My cards');
});

test('Today shows the link, and the settings have the switch', async () => {
  await TestBed.inject(Session).load();
  const page = await open('/');
  await vi.waitFor(() => expect(page.button('Practise')).toBeDefined());
  const names = [...page.element.querySelectorAll('main a, main button')].map(text);
  expect(names).toEqual([
    'Practise 20 questions', 'Mixed practice', 'Choose a topic', 'Mistake Notebook', 'My cards', 'Settings',
  ]);
  await TestBed.inject(Router).navigateByUrl('/settings');
  await vi.waitFor(() =>
    expect([...page.element.querySelectorAll('main a, main button')].map(text)).toEqual(['← Today', 'Sounds and vibration On', 'Sign out']));
  const toggle = page.button('Sounds')!;
  expect(toggle.getAttribute('role')).toBe('switch');
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  toggle.click();
  await vi.waitFor(() => expect(text(toggle)).toBe('Sounds and vibration Off'));
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(localStorage.getItem('sounds')).toBe('off');
});
