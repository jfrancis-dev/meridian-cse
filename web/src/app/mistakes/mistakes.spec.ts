import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { MistakeCard, MistakeDetail, MistakeList } from '../../../../shared/mistakes';
import { routes } from '../app.routes';
import { Session } from '../session';

const card = (n: number, change: Partial<MistakeCard> = {}): MistakeCard => ({
  questionId: `q-${n}`, topic: { id: 'logic', name: 'Logic' }, skill: { id: 'logic-x', name: 'Assumptions' }, stem: `Stem ${n}`,
  state: 'learning', streak: 0, dueOn: '2027-01-09', due: false, timesMissed: 1, reason: null, note: null, notice: null, ...change,
});
const topics: MistakeList['topics'] = [
  { id: 'logic', name: 'Logic', skills: [{ id: 'logic-x', name: 'Assumptions' }, { id: 'logic-y', name: 'Conclusions' }] },
  { id: 'verbal', name: 'Verbal', skills: [{ id: 'verbal-x', name: 'Synonyms' }] },
];
const listOf = (...mistakes: MistakeCard[]): MistakeList => ({ due: 0, topics, mistakes });
const detail = (change: Partial<MistakeDetail> = {}): MistakeDetail => ({
  ...card(1),
  question: {
    id: 'q-1', version: 1, topic: 'logic', skill: 'logic-x', stem: 'Stem 1', stimulus: null,
    options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
  },
  explanation: {
    correct: false, chosen: 1, answer: 3, solution: 'Solution', trap: null, source: null,
    rationales: { 1: 'Reason 1', 2: 'Reason 2', 3: 'Reason 3', 4: 'Reason 4' },
  },
  canRetry: true,
  ...change,
});
const refused = (error: string, status: number) => () => Response.json({ error, requestId: 'r-1' }, { status });

type Reply = (url: string) => Response | Promise<Response>;
let replies: { list: Reply; detail: Reply; change: Reply; start: Reply };
let sent: { method: string; url: string; body: unknown }[];
const sentBy = (method: string) => sent.filter((s) => s.method === method);

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
  sent = [];
  replies = {
    list: () => Response.json(listOf(card(1))),
    detail: () => Response.json(detail()),
    change: () => Response.json(card(1)),
    start: refused('not_found', 404),
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/today') return Response.json({ open: null, due: 0 });
    sent.push({ method: init!.method!, url, body: init!.body ? JSON.parse(init!.body as string) : null });
    if (init!.method === 'PATCH') return replies.change(url);
    if (url === '/api/sessions') return replies.start(url);
    return url.startsWith('/api/mistakes/') ? replies.detail(url) : replies.list(url);
  });
});
afterEach(() => vi.unstubAllGlobals());

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();

async function open(url: string) {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  const status = () => text(element.querySelector('main > [role=status]'));
  const alert = () => text(element.querySelector('[role=alert]'));
  const pressed = () => [...element.querySelectorAll('app-miss-reason [aria-pressed=true]')].map(text);
  const select = (label: string) =>
    [...element.querySelectorAll('label')].find((l) => text(l)!.startsWith(label))?.querySelector('select');
  const pick = (label: string, value: string) => {
    select(label)!.value = value;
    select(label)!.dispatchEvent(new Event('change'));
  };
  return { element, button, status, alert, pressed, select, pick, router: TestBed.inject(Router) };
}

describe('the notebook', () => {
  test('says the state, the reason and what happened to each question in words', async () => {
    const cards: [Partial<MistakeCard>, string][] = [
      [{ due: true, streak: 2, timesMissed: 3, reason: 'careless' }, 'Due now 2 of 4 correct reviews in a row Reason: Misread it Missed 3 times'],
      [{}, 'Next review January 9 0 of 4 correct reviews in a row'],
      [{ dueOn: null, reason: 'concept' }, "No more reviews before the exam 0 of 4 correct reviews in a row Reason: Didn't know how"],
      [{ state: 'mastered', streak: 4, dueOn: null }, 'Mastered'],
      [{ state: 'retired', dueOn: null, notice: 'withdrawn' }, 'Withdrawn No longer in the app. You can still read it here.'],
      [{ notice: 'corrected' }, 'Next review January 9 0 of 4 correct reviews in a row This question was corrected'],
      [{ due: true, streak: 3, notice: 'mastered_before' }, 'Due now 3 of 4 correct reviews in a row Mastered before a correction'],
    ];
    replies.list = () => Response.json(listOf(...cards.map(([change], index) => card(index, change))));
    const { element, status, button } = await open('/mistakes');
    await vi.waitFor(() => expect(status()).toBe('7 mistakes'));
    const words = (all: (string | undefined)[]) => all.map((line) => line!.replaceAll(' ', '')); // two lines have no space between them
    expect(words([...element.querySelectorAll('li a')].map(text))).toEqual(
      words(cards.map(([, line], index) => `Logic · Assumptions Stem ${index} ${line}`)),
    );
    expect(element.querySelector('li a')!.getAttribute('href')).toBe('/mistakes/q-0');
    expect(button('Start reviews')).toBeUndefined();
  });

  test('offers all due reviews, whatever the filters, and says when none are left', async () => {
    replies.list = () => Response.json({ due: 5, topics, mistakes: [] });
    const { button, alert } = await open('/mistakes?reason=rushed');
    await vi.waitFor(() => expect(text(button('Start reviews'))).toBe('Start reviews (5 due)'));
    button('Start reviews')!.click();
    await vi.waitFor(() => expect(alert()).toBe('There is nothing to review here any more.'));
    expect(sentBy('POST').map((s) => s.body)).toEqual([{ id: expect.any(String), kind: 'review', count: 10 }]);
  });

  test('takes the filters from the address, and puts them there', async () => {
    const { select, pick, router, element } = await open('/mistakes?topic=logic&skill=logic-y&reason=rushed&state=mastered');
    await vi.waitFor(() => expect(select('State')?.value).toBe('mastered'));
    expect(['Topic', 'Skill', 'Reason'].map((name) => select(name)!.value)).toEqual(['logic', 'logic-y', 'rushed']);
    expect(sent.at(-1)!.url).toBe('/api/mistakes?topic=logic&skill=logic-y&reason=rushed&state=mastered');
    expect(element.querySelector('li a')!.getAttribute('href')).toBe(
      '/mistakes/q-1?topic=logic&skill=logic-y&reason=rushed&state=mastered',
    );

    pick('Topic', 'verbal'); // the skill belongs to the old topic
    await vi.waitFor(() => expect(router.url).toBe('/mistakes?topic=verbal&reason=rushed&state=mastered'));
    await vi.waitFor(() => expect(sent.at(-1)!.url).toBe('/api/mistakes?topic=verbal&reason=rushed&state=mastered'));
    await vi.waitFor(() => expect([...select('Skill')!.options].map((o) => o.value)).toEqual(['', 'verbal-x']));
    expect(select('Skill')!.value).toBe('');
    pick('Skill', 'verbal-x');
    await vi.waitFor(() => expect(router.url).toBe('/mistakes?topic=verbal&reason=rushed&state=mastered&skill=verbal-x'));
    pick('Reason', '');
    pick('State', '');
    pick('Topic', '');
    await vi.waitFor(() => expect(router.url).not.toContain('topic'));
    await vi.waitFor(() => expect(select('Skill')).toBeUndefined());
  });

  test('leaves out what it does not know in the address', async () => {
    const { select, status } = await open('/mistakes?reason=lazy&state=toString&skill=logic-x&topic=a&topic=b');
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    expect(sentBy('GET').at(-1)!.url).toBe('/api/mistakes');
    expect(['Topic', 'Reason', 'State'].map((name) => select(name)!.value)).toEqual(['', '', '']);
  });

  test('ignores a late reply, or a late failure, that a newer filter has replaced', async () => {
    const { pick, status, element, alert } = await open('/mistakes');
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    for (const late of [() => Response.json(listOf(card(8), card(9))), refused('invalid', 400)]) {
      const answers: Record<string, (response: Response) => void> = {};
      replies.list = (url) => new Promise((resolve) => (answers[url.split('=')[1]!] = resolve));
      pick('Reason', 'rushed');
      await vi.waitFor(() => expect(answers['rushed']).toBeDefined());
      expect(status()).toBe('Getting things ready…');
      pick('Reason', 'guessed');
      await vi.waitFor(() => expect(answers['guessed']).toBeDefined());
      answers['guessed']!(Response.json(listOf(card(7))));
      await vi.waitFor(() => expect(status()).toBe('1 mistake'));
      answers['rushed']!(late());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(status()).toBe('1 mistake');
      expect(text(element.querySelector('.stem'))).toBe('Stem 7');
      expect(alert()).toBeUndefined();
    }
  });

  test('without any mistake it says so; without a match it offers to show all', async () => {
    replies.list = () => Response.json({ due: 0, topics: [], mistakes: [] });
    const first = await open('/mistakes');
    await vi.waitFor(() => expect(first.status()).toBe('Questions you miss will appear here.'));
    expect(first.element.querySelector('select')).toBeNull();
    expect(first.element.textContent).not.toContain('Show all');

    replies.list = (url) => Response.json(url.includes('?') ? listOf() : listOf(card(1), card(2)));
    await first.router.navigateByUrl('/mistakes?state=mastered');
    await vi.waitFor(() => expect(first.status()).toBe('No mistakes match.'));
    const all = [...first.element.querySelectorAll('a')].find((a) => a.textContent === 'Show all')!;
    all.click();
    await vi.waitFor(() => expect(first.status()).toBe('2 mistakes'));
    expect(first.router.url).toBe('/mistakes');
    expect(first.select('State')!.value).toBe('');
    expect(document.activeElement).toBe(first.element.querySelector('h1'));
  });

  test('if it does not load, it shows the request id, and "Try again" works', async () => {
    replies.list = refused('invalid', 400);
    const { button, element, status } = await open('/mistakes?state=mastered');
    await vi.waitFor(() => expect(element.textContent).toContain('r-1'));
    expect(status()).toBe('');
    replies.list = () => Response.json(listOf(card(1)));
    button('Try again')!.click();
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    expect(sent.at(-1)!.url).toBe('/api/mistakes?state=mastered');
    expect(element.querySelector('[role=alert]')).toBeNull();
  });
});

describe('one mistake', () => {
  async function show(change: Partial<MistakeDetail> = {}, url = '/mistakes/q-1') {
    replies.detail = () => Response.json(detail(change));
    const page = await open(url);
    await vi.waitFor(() => expect(text(page.element.querySelector('h1'))).toBe('Your mistake'));
    return page;
  }

  test('opens at its top with both answers marked and explained, and goes back to the same filters', async () => {
    const { element, button } = await show({}, '/mistakes/q-1?topic=logic&state=learning');
    await vi.waitFor(() => expect(document.activeElement).toBe(element.querySelector('h1')));
    expect(element.querySelector('h1 + a')!.getAttribute('href')).toBe('/mistakes?topic=logic&state=learning');
    expect([...element.querySelectorAll('.verdict')].map((v) => `${text(v.closest('button'))}`)).toEqual([
      expect.stringMatching(/^Option 1 ?✗ Your answer$/), expect.stringMatching(/^Option 3 ?✓ Correct answer$/),
    ]);
    expect(element.querySelector('app-explanation')!.textContent).toMatch(/Reason 1.*Reason 3.*Solution.*Reason 2.*Reason 4/s);

    button('Retry')!.click();
    await vi.waitFor(() => expect(element.textContent).toContain('There is nothing to review here any more.'));
    expect(sentBy('POST').map((s) => s.body)).toEqual([{ id: expect.any(String), kind: 'review', question: 'q-1', count: 1 }]);
  });

  test('a withdrawn question can be read but not tried again', async () => {
    const { element, button } = await show({ state: 'retired', dueOn: null, notice: 'withdrawn', canRetry: false });
    expect(text(element.querySelector('app-mistake-state'))).toMatch(/^Withdrawn ?No longer in the app\. You can still read it here\.$/);
    expect(button('Retry')).toBeUndefined();
    expect(button('Save note')).toBeDefined();
  });

  test('one tap saves the reason, more taps wait, and a failure brings the old one back', async () => {
    const { button, pressed, alert } = await show({ reason: 'rushed' });
    expect(pressed()).toEqual(['✓ Rushed']);
    let answer!: (response: Response) => void;
    replies.change = () => new Promise((resolve) => (answer = resolve));
    button('Guessed')!.click();
    await vi.waitFor(() => expect(pressed()).toEqual(['✓ Guessed']));
    button('Misread it')!.click();
    await vi.waitFor(() => expect(sentBy('PATCH')).toHaveLength(1));
    expect(button('Misread it')!.getAttribute('aria-disabled')).toBe('true');
    expect(sentBy('PATCH')[0]).toEqual({ method: 'PATCH', url: '/api/mistakes/q-1', body: { reason: 'guessed' } });
    answer(Response.json(card(1, { reason: 'guessed' })));
    await vi.waitFor(() => expect(button('Misread it')!.getAttribute('aria-disabled')).toBe('false'));
    expect(pressed()).toEqual(['✓ Guessed']);

    replies.change = refused('invalid', 400);
    button('Misread it')!.click();
    await vi.waitFor(() => expect(alert()).toBeDefined());
    expect(pressed()).toEqual(['✓ Guessed']);
    replies.change = () => Response.json(card(1));
    button('Misread it')!.click();
    await vi.waitFor(() => expect(alert()).toBeUndefined());
    expect(pressed()).toEqual(['✓ Misread it']);
    button('Misread it')!.click(); // already chosen
    expect(sentBy('PATCH')).toHaveLength(3);
  });

  test('the note stays in the field when saving fails, and what she types meanwhile is kept', async () => {
    const { element, button, alert } = await show({ note: 'Old note' });
    const field = element.querySelector('textarea')!;
    const said = () => text(element.querySelector('form [role=status]'));
    expect(field.value).toBe('Old note');
    const type = (value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };
    replies.change = refused('invalid', 400);
    type('New note');
    button('Save note')!.click();
    await vi.waitFor(() => expect(alert()).toBeDefined());
    expect(field.value).toBe('New note');
    expect(said()).toBe('');

    replies.change = () => Response.json(card(1, { note: 'New note' }));
    button('Save note')!.click();
    await vi.waitFor(() => expect(said()).toBe('Saved'));
    expect(alert()).toBeUndefined();
    expect(sentBy('PATCH').map((s) => s.body)).toEqual([{ note: 'New note' }, { note: 'New note' }]);

    let answer!: (response: Response) => void;
    replies.change = () => new Promise((resolve) => (answer = resolve));
    type('');
    await vi.waitFor(() => expect(said()).toBe(''));
    button('Save note')!.click();
    button('Sav')!.click();
    await vi.waitFor(() => expect(button('Saving…')).toBeDefined());
    type('One more');
    answer(Response.json(card(1)));
    await vi.waitFor(() => expect(button('Save note')).toBeDefined());
    expect(field.value).toBe('One more');
    expect(said()).toBe(''); // the newer text is not saved yet
    expect(sentBy('PATCH').at(-1)!.body).toEqual({ note: '' });
    expect(sentBy('PATCH')).toHaveLength(3);
  });

  test('one that is not hers leads to Today; other failures offer another try', async () => {
    replies.detail = refused('not_found', 404);
    const { router, button, element } = await open('/mistakes/q-1');
    await vi.waitFor(() => expect(router.url).toBe('/'));

    replies.detail = refused('invalid', 400);
    await router.navigateByUrl('/mistakes/q-1');
    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    expect(element.textContent).toContain('r-1');
    replies.detail = () => Response.json(detail());
    button('Try again')!.click();
    await vi.waitFor(() => expect(text(element.querySelector('h1'))).toBe('Your mistake'));
  });

  test('a token that is refused shows sign-in', async () => {
    replies.detail = refused('signed_out', 401);
    await open('/mistakes/q-1');
    await vi.waitFor(() => expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' }));
  });
});
