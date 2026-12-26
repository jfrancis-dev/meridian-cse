import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me } from '../../../../shared/api';
import type { Feedback } from '../../../../shared/quiz';
import { Moments, type Moment } from '../moments';
import { Session } from '../session';
import { Today } from '../today';
import { rewards } from './providers';

const me = (xp: number, streak?: Me['streak']): Me => ({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp, streak });
const feedback = (xp: number): Feedback => ({
  correct: true, chosen: 3, answer: 3, rationales: {}, solution: '', trap: null, source: null, xp, card: null, review: null, reason: null,
});
const correct = (xp: number): Moment => ({ kind: 'correct', feedback: feedback(xp) });

/** What /api/me answers now, and how often it was asked. */
let reply: () => Response | Promise<Response>;
let asked: number;
let heard: Moment[];

beforeEach(() => {
  asked = 0;
  heard = [];
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/me') {
      asked++;
      return reply();
    }
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    return Response.json({ token: 't' });
  });
  TestBed.configureTestingModule({ providers: [provideRouter([]), ...rewards] });
  TestBed.inject(Moments).listen((moment) => moment.kind === 'levelUp' && heard.push(moment));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets every reply that is ready arrive. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Opens Today, after the app has loaded `start`. */
async function open(start: Me, later = start) {
  reply = () => Response.json(start);
  await TestBed.inject(Session).load();
  reply = () => Response.json(later);
  const fixture = TestBed.createComponent(Today);
  await settle();
  await fixture.whenStable();
  const card = (fixture.nativeElement as HTMLElement).querySelector('app-level-card')!;
  /** Its lines, from top to bottom. */
  const lines = async () => {
    await fixture.whenStable();
    return [...card.querySelectorAll('p')].map((p) => p.textContent!.trim().replace(/\s+/g, ' '));
  };
  return { fixture, card, lines };
}
const sentence = 'Level shows effort, not your predicted exam score.';
const covered = 'Two rest days a week are covered.';

test.each<[string, Me, string[]]>([
  ['a new learner', me(0, { days: 0, longest: 0, rested: 0 }), ['SG 1', '0 XP', '25 XP to SG 2', sentence, 'A day counts after 5 answers.', covered]],
  ['one day', me(160, { days: 1, longest: 1, rested: 0 }), ['SG 3', '160 XP', '65 XP to SG 4', sentence, 'Streak: 1 day', covered]],
  ['five days, and twelve before', me(1300, { days: 5, longest: 12, rested: 0 }), [
    'SG 8', '1,300 XP', '300 XP to SG 9', sentence, 'Streak: 5 days', 'Longest: 12 days', covered,
  ]],
  ['one rest day', me(225, { days: 5, longest: 5, rested: 1 }), [
    'SG 4', '225 XP', '175 XP to SG 5', sentence, 'Streak: 5 days', 'You rested 1 day. Your streak is safe.',
  ]],
  ['two rest days', me(225, { days: 5, longest: 6, rested: 2 }), [
    'SG 4', '225 XP', '175 XP to SG 5', sentence, 'Streak: 5 days', 'Longest: 6 days', 'You rested 2 days. Your streak is safe.',
  ]],
  ['a streak that ended', me(225, { days: 0, longest: 12, rested: 0 }), [
    'SG 4', '225 XP', '175 XP to SG 5', sentence, 'Welcome back. Longest: 12 days', covered,
  ]],
  ['the highest level, and no streak from the server', me(30_000), ['SG 33', '30,000 XP', sentence]],
])('Today shows %s', async (_name, start, expected) => {
  const { card, lines } = await open(start);
  expect(await lines()).toEqual(expected);
  expect(card.querySelectorAll('a, button, [tabindex]')).toHaveLength(0);
  expect(card.querySelector('.bar')!.getAttribute('aria-hidden')).toBe('true');
});

test('the bar shows how much of the level is done', async () => {
  const { card } = await open(me(125)); // SG 3 goes from 100 to 225
  expect(card.querySelector<HTMLElement>('.bar div')!.style.width).toBe('20%');
});

test('Today asks again when it opens, and a level that rises is reported once', async () => {
  const { lines } = await open(me(20), me(24));
  expect(asked).toBe(2);
  expect((await lines()).slice(0, 2)).toEqual(['SG 1', '24 XP']);
  expect(heard).toEqual([]);

  reply = () => Response.json(me(34));
  const moments = TestBed.inject(Moments);
  moments.report(correct(10));
  moments.report(correct(10)); // two replies with the same new level
  await settle();
  expect(asked).toBe(4);
  expect((await lines()).slice(0, 2)).toEqual(['SG 2', '34 XP']);
  expect(heard).toEqual([{ kind: 'levelUp' }]);
  moments.report({ kind: 'lessonDone' });
  await settle();
  expect(heard).toHaveLength(1);
});

test('an answer that waited in the browser pays on the card as soon as it is saved, without leaving Today', async () => {
  localStorage.setItem('unsent:s-1', JSON.stringify({ id: 'a-1', questionId: 'q-1', chosen: 1, ms: 5 }));
  const others = globalThis.fetch;
  let save!: () => void;
  vi.stubGlobal('fetch', async (url: string) => {
    if (!url.endsWith('/answers')) return others(url);
    await new Promise<void>((resolve) => (save = resolve));
    reply = () => Response.json(me(10));
    return Response.json(feedback(10));
  });
  const { lines } = await open(me(0));
  expect((await lines())[1]).toBe('0 XP');
  save();
  await vi.waitFor(async () => expect((await lines())[1]).toBe('10 XP'));
  expect(localStorage).toHaveLength(0);
});

test('a wrong answer that waited pays nothing, and still counts for the day on the card at once', async () => {
  localStorage.setItem('unsent:s-1', JSON.stringify({ id: 'a-1', questionId: 'q-1', chosen: 1, ms: 5 }));
  const others = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: string) => {
    if (!url.endsWith('/answers')) return others(url);
    reply = () => Response.json(me(160, { days: 1, longest: 6, rested: 0 }));
    return Response.json(feedback(0));
  });
  const { lines } = await open(me(160, { days: 0, longest: 6, rested: 0 }));
  await vi.waitFor(async () => expect((await lines()).slice(4)).toEqual(['Streak: 1 day', 'Longest: 6 days', covered]));
});

test('opening the app reports no level, however high', async () => {
  await open(me(5000));
  expect(asked).toBe(2);
  expect(heard).toEqual([]);
});

test('only moments that may have paid ask again', async () => {
  await open(me(100));
  const moments = TestBed.inject(Moments);
  const asks = async (moment: Moment) => {
    const before = asked;
    moments.report(moment);
    await settle();
    return asked - before;
  };
  expect(await asks(correct(10))).toBe(1);
  expect(await asks(correct(0))).toBe(0);
  expect(await asks({ kind: 'missed', feedback: feedback(0) })).toBe(0);
  for (const kind of ['lessonDone', 'bossBeaten', 'mockDone'] as const) expect(await asks({ kind }), kind).toBe(1);
  for (const kind of ['cracked', 'mastered', 'levelUp', 'planDone'] as const) expect(await asks({ kind }), kind).toBe(0);
});

test.each<[string, () => Response]>([
  ['the server fails', () => Response.json({ error: 'unavailable', requestId: 'r-1' }, { status: 503 })],
  ['the token is refused', () => Response.json({ error: 'signed_out', requestId: 'r-1' }, { status: 401 })],
  ['there is no connection', () => { throw new TypeError('offline'); }],
])('if %s, nothing changes', async (_name, fails) => {
  const { fixture, lines } = await open(me(100, { days: 2, longest: 2, rested: 0 }));
  const page = fixture.nativeElement as HTMLElement;
  const before = [await lines(), page.textContent];
  vi.useFakeTimers();
  const count = asked;
  reply = fails;
  TestBed.inject(Moments).report(correct(10));
  await vi.advanceTimersByTimeAsync(5000);
  vi.useRealTimers();
  expect(asked).toBe(count + 2); // the automatic second try
  expect([await lines(), page.textContent]).toEqual(before);
  expect(TestBed.inject(Session).state().status).toBe('ready');
  expect(heard).toEqual([]);
});

test('a late reply does not lower the XP', async () => {
  const { lines } = await open(me(100));
  const replies: ((response: Response) => void)[] = [];
  reply = () => new Promise((resolve) => replies.push(resolve));
  const moments = TestBed.inject(Moments);
  moments.report(correct(10));
  moments.report(correct(10));
  await vi.waitFor(() => expect(replies).toHaveLength(2));
  replies[1]!(Response.json(me(120)));
  await settle();
  replies[0]!(Response.json(me(110)));
  await settle();
  expect((await lines()).slice(0, 2)).toEqual(['SG 3', '120 XP']);
});

test('another session starts from its own XP, and drops a reply that was meant for the one before', async () => {
  await open(me(5000));
  let late: ((response: Response) => void) | undefined;
  reply = () => new Promise((resolve) => (late = resolve));
  TestBed.inject(Moments).report(correct(10));
  await vi.waitFor(() => expect(late).toBeDefined());

  const session = TestBed.inject(Session);
  await session.signOut();
  reply = () => Response.json(me(10));
  await session.load();
  late!(Response.json(me(9000)));
  await settle();
  const fixture = TestBed.createComponent(Today);
  await settle();
  await fixture.whenStable();
  expect((fixture.nativeElement as HTMLElement).querySelector('app-level-card')!.textContent).toMatch(/SG 1\s*10 XP/);
  expect(heard).toEqual([]);
});
