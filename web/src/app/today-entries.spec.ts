import { Component, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Session } from './session';
import { Today } from './today';
import { TODAY_ENTRY, type TodayEntry } from './today-entries';

@Component({ template: `<a href="/one">First entry</a>` })
class First {}
@Component({ template: `<button type="button">Second entry</button>` })
class Second {}

const entry = (useValue: TodayEntry): Provider => ({ provide: TODAY_ENTRY, multi: true, useValue });

/** The texts of the buttons and links on Today, from top to bottom. */
async function shown(providers: Provider[]) {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
  });
  TestBed.configureTestingModule({ providers: [provideRouter([]), ...providers] });
  await TestBed.inject(Session).load();
  const fixture = TestBed.createComponent(Today);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  // Only what the reply of the plan brings may stand below it.
  expect(element.querySelector('app-theme-switch')!.nextElementSibling!.className).toBe('halves more');
  return [...element.querySelectorAll('main button, main a')].map((e) => e.textContent!.trim());
}
afterEach(() => vi.unstubAllGlobals());

const before = ['Practise 20 questions', 'Mixed practice', 'Choose a topic', 'Mistake Notebook'];

test('Today shows the entries of the modules in their order, before "Sign out"', async () => {
  const onlyPlan = entry({ next: async () => ({ label: 'A lesson', link: '/lessons' }) });
  expect(await shown([entry({ component: First }), onlyPlan, entry({ component: Second })])).toEqual([
    ...before, 'First entry', 'Second entry', 'Sign out',
  ]);
});

test('without entries Today is as before', async () => {
  expect(await shown([])).toEqual([...before, 'Sign out']);
});
