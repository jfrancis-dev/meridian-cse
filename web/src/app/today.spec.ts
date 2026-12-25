import type { ValueProvider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { appConfig } from './app.config';
import { Session } from './session';
import { Today } from './today';
import { TODAY_ENTRY } from './today-entries';

/** What the modules add to Today in the real app: the lessons, the level card, and the cards with the sounds. */
const entries = (appConfig.providers.flat(9) as ValueProvider[]).filter((provider) => provider.provide === TODAY_ENTRY);
const replyOf = (due: number) => async () => Response.json({ open: { id: 'p-1', answered: 3, total: 10 }, due });

async function open(today: () => Promise<Response>, providers: ValueProvider[] = []) {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    return url === '/api/today' ? today() : Response.json({ lessons: [] });
  });
  TestBed.configureTestingModule({ providers: [provideRouter([]), ...providers] });
  await TestBed.inject(Session).load();
  const fixture = TestBed.createComponent(Today);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const textsOf = (selector: string) => [...element.querySelectorAll(selector)].map((e) => e.textContent!.trim());
  return { element, textsOf, filled: () => textsOf('button:not(.quiet)') };
}
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Today has one filled button', () => {
  test('"Mixed practice" with nothing due', async () => {
    const { filled, textsOf } = await open(replyOf(0));
    await vi.waitFor(() => expect(textsOf('a.tile')).toContain('Continue your practice (3 of 10 answered)'));
    expect(filled()).toEqual(['Mixed practice']);
  });

  test('"Start reviews" once they are due, and "Mixed practice" is still the same element before it', async () => {
    let reply!: (response: Response) => void;
    const { filled, element, textsOf } = await open(() => new Promise((resolve) => (reply = resolve)));
    expect(filled()).toEqual(['Mixed practice']); // no reply yet
    const mixed = element.querySelector('button');
    reply(await replyOf(5)());
    await vi.waitFor(() => expect(filled()).toEqual(['Start reviews (5 due)']));
    expect(element.querySelector('button')).toBe(mixed);
    expect(textsOf('button').slice(0, 2)).toEqual(['Mixed practice', 'Start reviews (5 due)']);
  });

  test('"Mixed practice" if the reply fails', async () => {
    let asked = 0;
    const { filled } = await open(async () => {
      asked++;
      return Response.json({ error: 'invalid', requestId: 'r-1' }, { status: 400 });
    });
    expect(asked).toBeGreaterThan(0);
    expect(filled()).toEqual(['Mixed practice']);
  });
});

const cases: [string, ValueProvider[], string[]][] = [
  ['all modules', entries, ['Lessons', 'My cards']],
  ['no lessons', entries.slice(1), ['My cards']],
  ['no rewards', entries.slice(0, 1), ['Lessons']],
  ['no modules', [], []],
];
test.each(cases)('with %s, each link to a screen is a tile', async (_name, providers, links) => {
  expect(entries).toHaveLength(3);
  const { textsOf } = await open(replyOf(0), providers);
  expect(textsOf('.tiles a')).toEqual(['Choose a topic', 'Mistake Notebook', ...links]);
  expect(textsOf('.tiles a:not(.tile)')).toEqual([]);
});
