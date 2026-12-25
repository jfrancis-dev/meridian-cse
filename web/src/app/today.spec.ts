import { Component, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Session } from './session';
import { Today } from './today';
import { TODAY_ENTRY } from './today-entries';

@Component({ template: `<a class="tile" href="/one">A module</a>` })
class Entry {}

const replyOf = (due: number) => async () => Response.json({ open: { id: 'p-1', answered: 3, total: 10 }, due });

async function open(today: () => Promise<Response>, providers: Provider[] = []) {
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

test('the entries of the modules stand among the tiles, and without any the tiles are complete', async () => {
  const { textsOf, element } = await open(replyOf(0), [{ provide: TODAY_ENTRY, multi: true, useValue: { component: Entry } }]);
  expect(textsOf('.tiles a.tile')).toEqual(['Choose a topic', 'Mistake Notebook', 'A module']);
  expect(element.querySelector('.tiles')!.children).toHaveLength(3);
  TestBed.resetTestingModule();
  const without = await open(replyOf(0));
  expect(without.textsOf('.tiles a.tile')).toEqual(['Choose a topic', 'Mistake Notebook']);
  expect(without.element.querySelector('.tiles')!.children).toHaveLength(2);
});
