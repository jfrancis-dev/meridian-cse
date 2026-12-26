// The settings: what stands there, in which order, and what a choice that is not saved leaves.
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Session } from './session';
import { Settings } from './settings';
import { TODAY_ENTRY } from './today-entries';

@Component({ selector: 'app-one', template: `<button type="button">A module</button>` })
class One {}

let dailyMinutes: number;
beforeEach(() => {
  dailyMinutes = 45;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me' && init?.method === 'PATCH') return Response.json({ error: 'invalid', requestId: 'r-7' }, { status: 400 });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes, daysLeft: 79, xp: 0 });
    throw new Error(`Not expected: ${url}`);
  });
});
afterEach(() => vi.unstubAllGlobals());

async function open(modules = true) {
  const entry = { provide: TODAY_ENTRY, multi: true, useValue: { setting: One } };
  TestBed.configureTestingModule({ providers: [provideRouter([]), ...(modules ? [entry] : [])] });
  await TestBed.inject(Session).load();
  return show();
}
async function show() {
  const fixture = TestBed.createComponent(Settings);
  document.body.append(fixture.nativeElement as HTMLElement); // or nothing can have the focus
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  return { element, close: () => fixture.destroy(), checked: () => element.querySelector<HTMLInputElement>('app-daily-minutes input:checked')?.value };
}

test('minutes, appearance, what the modules add, and "Sign out" stand below each other', async () => {
  const { element } = await open();
  expect([...element.querySelectorAll('main > *')].map((e) => e.tagName.toLowerCase())).toEqual([
    'div', 'h1', 'app-daily-minutes', 'app-theme-switch', 'app-one', 'app-sign-out-button',
  ]);
  expect(document.activeElement).toBe(element.querySelector('h1'));
  TestBed.resetTestingModule();
  const without = await open(false);
  expect(without.element.querySelectorAll('main > *')).toHaveLength(5);
});

test('without a plan the minutes are those the session began with, and another person has her own', async () => {
  const page = await open();
  expect(page.checked()).toBe('45');
  page.close();
  dailyMinutes = 15;
  await TestBed.inject(Session).load();
  expect((await show()).checked()).toBe('15');
});

test('a choice that is not saved leaves its code at the end of the page', async () => {
  const { element, checked } = await open();
  element.querySelector<HTMLInputElement>('app-daily-minutes input[value="15"]')!.click();
  await vi.waitFor(() => expect(element.querySelector('app-daily-minutes [role=alert]')?.textContent).toBe('Your choice was not saved. Try again in a minute.'));
  expect(element.querySelector('main > :last-child')!.textContent).toBe('If it keeps happening, send this code: r-7');
  await vi.waitFor(() => expect(checked()).toBe('45'));
});
