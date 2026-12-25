import { TestBed } from '@angular/core/testing';
import { Theme } from './theme';
import { ThemeSwitch } from './theme-switch';

const root = document.documentElement;
/** Her phone. Only its listeners hear about a change. */
let phone: { matches: boolean; listeners: (() => void)[] };
const phoneChanges = (dark: boolean) => {
  phone.matches = dark;
  for (const listener of phone.listeners) listener();
};
const meta = (name: string) => root.querySelector(`meta[name="${name}"]`)!.getAttribute('content');

beforeEach(() => {
  localStorage.clear();
  document.head.insertAdjacentHTML('beforeend', '<meta name="color-scheme" content="" /><meta name="theme-color" content="first" />');
  root.style.setProperty('--page', 'the page');
  phone = { matches: false, listeners: [] };
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === '(prefers-color-scheme: dark)' && phone.matches;
    },
    addEventListener: (_type: string, listener: () => void) => phone.listeners.push(listener),
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.head.querySelectorAll('meta[name="color-scheme"], meta[name="theme-color"]').forEach((e) => e.remove());
  root.removeAttribute('style');
  delete root.dataset['theme'];
});

test('"Automatic" follows the phone, also while the app is open, and stores nothing', () => {
  const theme = TestBed.inject(Theme);
  expect([theme.choice(), root.dataset['theme'], meta('color-scheme'), meta('theme-color')]).toEqual(['auto', 'light', 'light', 'the page']);
  phoneChanges(true);
  expect([root.dataset['theme'], meta('color-scheme')]).toEqual(['dark', 'dark']);
  phoneChanges(false);
  expect(root.dataset['theme']).toBe('light');
  expect(localStorage).toHaveLength(0);
});

test('her choice shows at once, stays when the phone changes, and is kept until she takes "Automatic"', () => {
  const theme = TestBed.inject(Theme);
  theme.choose('dark');
  expect([theme.choice(), root.dataset['theme'], localStorage.getItem('theme')]).toEqual(['dark', 'dark', 'dark']);
  theme.choose('light');
  phoneChanges(true);
  expect([root.dataset['theme'], localStorage.getItem('theme')]).toEqual(['light', 'light']);
  theme.choose('auto');
  expect([root.dataset['theme'], localStorage.length]).toEqual(['dark', 0]);
});

test.each([['light', 'light'], ['dark', 'dark'], ['auto', 'auto'], ['blue', 'auto'], ['', 'auto']])('reads the stored "%s" as %s', (stored, choice) => {
  localStorage.setItem('theme', stored);
  expect(TestBed.inject(Theme).choice()).toBe(choice);
});

test('without storage, a choice still works', () => {
  const no = () => {
    throw new Error('refused');
  };
  vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
  const theme = TestBed.inject(Theme);
  theme.choose('dark');
  expect(root.dataset['theme']).toBe('dark');
  theme.choose('auto');
  expect(root.dataset['theme']).toBe('light');
});

test.each<[string, unknown]>([
  ['has no matchMedia', undefined],
  ['refuses it', () => {
    throw new Error('refused');
  }],
  ['cannot tell about changes', () => ({ matches: false })],
])('if the browser %s, "Automatic" is light and her choice works', (_name, matchMedia) => {
  vi.stubGlobal('matchMedia', matchMedia);
  const theme = TestBed.inject(Theme);
  expect(root.dataset['theme']).toBe('light');
  theme.choose('dark');
  expect(root.dataset['theme']).toBe('dark');
});

test('without a page colour, the colour of the browser bar stays', () => {
  root.removeAttribute('style');
  TestBed.inject(Theme);
  expect(meta('theme-color')).toBe('first');
});

test('the switch shows the choice, and a tap changes it', async () => {
  localStorage.setItem('theme', 'light');
  const fixture = TestBed.createComponent(ThemeSwitch);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const radios = [...element.querySelectorAll('input')];
  expect(element.querySelector('legend')!.textContent).toBe('Appearance');
  expect([...element.querySelectorAll('label')].map((l) => l.textContent!.trim())).toEqual(['Automatic', 'Light', 'Dark']);
  expect(radios.map((r) => r.checked)).toEqual([false, true, false]);
  radios[2]!.click();
  expect([root.dataset['theme'], localStorage.getItem('theme')]).toEqual(['dark', 'dark']);
});
