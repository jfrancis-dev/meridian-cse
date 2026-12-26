import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { MistakeCard, MistakeDetail, MistakeList } from '../../../../shared/mistakes';
import { routes } from '../app.routes';
import { Auth } from '../auth';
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
/** A sign-in token of this person, or null when nobody is signed in. */
let token: string | null;
const tokenOf = (person: string) => `head.${btoa(JSON.stringify({ sub: person, email: `${person}@example.com` }))}.sign`;
const sentBy = (method: string) => sent.filter((s) => s.method === method);

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
  localStorage.clear();
  token = tokenOf('her-id');
  sent = [];
  replies = {
    list: () => Response.json(listOf(card(1))),
    detail: () => Response.json(detail()),
    change: () => Response.json(card(1)),
    start: refused('not_found', 404),
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    sent.push({ method: init!.method!, url, body: init!.body ? JSON.parse(init!.body as string) : null });
    if (init!.method === 'PATCH') return replies.change(url);
    if (url === '/api/sessions') return replies.start(url);
    return url.startsWith('/api/mistakes/') ? replies.detail(url) : replies.list(url);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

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
      [{ due: true, streak: 2, timesMissed: 3, reason: 'careless' }, 'Due now Cracked twice: 2 of 4 correct reviews in a row Reason: Misread it Missed 3 times'],
      [{}, 'Next review January 9 New: 0 of 4 correct reviews in a row'],
      [{ dueOn: null, reason: 'concept' }, "No more reviews before the exam New: 0 of 4 correct reviews in a row Reason: Didn't know how"],
      [{ state: 'mastered', streak: 4, dueOn: null }, 'Mastered'],
      [{ state: 'retired', dueOn: null, notice: 'withdrawn' }, 'Withdrawn No longer in the app. You can still read it here.'],
      [{ notice: 'corrected' }, 'Next review January 9 New: 0 of 4 correct reviews in a row This question was corrected'],
      [{ due: true, streak: 3, notice: 'mastered_before' }, 'Due now Nearly broken: 3 of 4 correct reviews in a row Mastered before a correction'],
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

  test('opens with the focus on its heading, and a filter leaves the focus alone', async () => {
    const { element, status, select, pick, router } = await open('/');
    await router.navigateByUrl('/mistakes');
    await vi.waitFor(() => expect(document.activeElement).toBe(element.querySelector('h1')));
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    select('Reason')!.focus();
    replies.list = () => Response.json(listOf(card(1), card(2)));
    pick('Reason', 'rushed');
    await vi.waitFor(() => expect(status()).toBe('2 mistakes'));
    expect(document.activeElement).toBe(select('Reason'));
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

  test('"Show all" is there while a filter is on, also with a match, and clears them all', async () => {
    const { element, status, router, pick, select } = await open('/mistakes?state=nonsense');
    const showAll = () => [...element.querySelectorAll('a')].find((a) => a.textContent === 'Show all');
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    expect(showAll()).toBeUndefined(); // that is no filter
    select('Reason')!.focus();
    pick('Topic', 'logic');
    pick('Reason', 'rushed');
    await vi.waitFor(() => expect(router.url).toContain('reason=rushed'));
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    expect(document.activeElement).toBe(select('Reason'));
    expect(element.querySelector('main > [role=status]')!.nextElementSibling).toBe(showAll());
    showAll()!.click();
    await vi.waitFor(() => expect(router.url).toBe('/mistakes'));
    await vi.waitFor(() => expect(showAll()).toBeUndefined());
    expect(document.activeElement).toBe(element.querySelector('h1'));
  });

  test('a drawing stands there while it first loads, when it is empty and without a match', async () => {
    let reply!: (response: Response) => void;
    replies.list = () => new Promise((resolve) => (reply = resolve));
    const { element, status, router } = await open('/mistakes');
    const picture = () => element.querySelector('main > .picture svg[aria-hidden=true]');
    await vi.waitFor(() => expect(reply).toBeDefined());
    expect(picture()).not.toBeNull();
    replies.list = (url) => Response.json(url.includes('?') ? listOf() : listOf(card(1)));
    reply(Response.json({ due: 0, topics: [], mistakes: [] }));
    await vi.waitFor(() => expect(status()).toBe('Questions you miss will appear here.'));
    expect(picture()).not.toBeNull();
    await router.navigateByUrl('/mistakes?reason=rushed');
    await vi.waitFor(() => expect(status()).toBe('No mistakes match.'));
    expect(picture()).not.toBeNull();
    await router.navigateByUrl('/mistakes');
    await vi.waitFor(() => expect(status()).toBe('1 mistake'));
    expect(picture()).toBeNull();
  });

  test('during a failure, "Try again" is the only filled button', async () => {
    replies.list = () => Response.json({ due: 5, topics, mistakes: [card(1)] });
    const { element, pick, button } = await open('/mistakes');
    const filled = () => [...element.querySelectorAll('button:not(.quiet)')].map(text);
    await vi.waitFor(() => expect(filled()).toEqual(['Start reviews (5 due)']));
    replies.list = refused('invalid', 400);
    pick('Reason', 'rushed');
    await vi.waitFor(() => expect(filled()).toEqual(['Try again']));
    expect(button('Start reviews')).toBeDefined();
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

  test.each([
    ['assumption-find', 'Lesson: Take it away and see', '/lessons/take-it-away'],
    ['conclusion-must', 'Lesson: Must it be true?', '/lessons/must-be-true'],
    ['analogy-worker', 'Lesson: Make the sentence exact', '/lessons/exact-sentence'],
    ['analogy-cause', 'Lesson: Which way does it run?', '/lessons/which-way'],
    ['analogy-degree', 'Lesson: Which way does it run?', '/lessons/which-way'],
    ['logic-syllogism', 'Lesson: Draw it before you trust it', '/lessons/draw-it'],
    ['logic-conditional', 'Lesson: Which way does “if” point?', '/lessons/if-then'],
    ['operations-fraction', 'Lesson: Same-size pieces first', '/lessons/same-size-pieces'],
    ['problems-percent', 'Lesson: Percent of what is left', '/lessons/what-is-left'],
    ['sequence-changing', 'Lesson: Look at the gaps', '/lessons/look-at-gaps'],
    ['data-percent', 'Lesson: Big jump or big percent?', '/lessons/jump-or-percent'],
    ['completion-transition', 'Lesson: Find the link before the word', '/lessons/link-first'],
    ['structure-modifier', 'Lesson: Put it beside its word', '/lessons/beside-its-word'],
    ['organize-order', 'Lesson: Who is “she”?', '/lessons/who-is-she'],
    ['meaning-context', 'Lesson: Let the sentence prove it', '/lessons/sentence-proves'],
    ['error-agreement', 'Lesson: Find the real subject', '/lessons/real-subject'],
    ['reading-inference', 'Lesson: Point to the proof', '/lessons/point-to-proof'],
    ['constitution-president', 'Lesson: What stops under martial law?', '/lessons/martial-law'],
    ['ethics-gifts', 'Lesson: A gift by any other name', '/lessons/gift-or-favor'],
    ['rights-concepts', 'Lesson: Every person, or only citizens?', '/lessons/every-person'],
    ['rights-civil', 'Lesson: Every person, or only citizens?', '/lessons/every-person'],
    ['environment-waste', 'Lesson: What happens to it next?', '/lessons/what-next'],
    ['meaning-roots', 'Lesson: Test the word part', '/lessons/test-the-part'],
    ['meaning-connotation', 'Lesson: Praise, plain or insult?', '/lessons/praise-or-insult'],
    ['meaning-antonym', 'Lesson: Praise, plain or insult?', '/lessons/praise-or-insult'],
    ['logic-ordering', 'Lesson: Start with the sure place', '/lessons/sure-place'],
    ['assumption-causal', 'Lesson: What else could explain it?', '/lessons/what-else'],
    ['argument-evidence', 'Lesson: What else could explain it?', '/lessons/what-else'],
  ])('a mistake with the skill %s links to its lesson, right below the explanation', async (id, name, address) => {
    const { element } = await show({ skill: { id, name: 'X' } });
    const link = element.querySelector('app-explanation + a')!;
    expect([text(link), link.getAttribute('href')]).toEqual([name, address]);
  });

  test('a mistake whose skill has no lesson shows no link to one', async () => {
    const { element } = await show();
    expect(element.querySelector('app-explanation')!.nextElementSibling!.tagName).toBe('APP-MISS-REASON');
    expect(element.textContent).not.toContain('Lesson:');
  });

  test('its state is drawn, and shows in words', async () => {
    const { element } = await show({ streak: 3 });
    expect(element.querySelectorAll('app-mistake-state app-card-art .line')).toHaveLength(3);
    expect(text(element.querySelector('app-mistake-state'))).toContain('Nearly broken: 3 of 4 correct reviews in a row');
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

  test('after a lost reply it shows the reason that the server has, or none if it cannot ask', async () => {
    const { button, pressed, alert, element } = await show({ reason: 'rushed' });
    const lost = () => Promise.reject(new TypeError('Failed to fetch'));
    replies.change = lost;
    replies.detail = () => Response.json(detail({ reason: 'guessed' })); // it was saved
    button('Guessed')!.click();
    await vi.waitFor(() => expect(button('Guessed')!.getAttribute('aria-disabled')).toBe('true'));
    await vi.waitFor(() => expect(button('Guessed')!.getAttribute('aria-disabled')).toBe('false'), 5000);
    expect(pressed()).toEqual(['✓ Guessed']);
    expect(alert()).toBeUndefined();

    button('Misread it')!.click(); // this one was not
    await vi.waitFor(() => expect(alert()).toContain('Could not reach the app.'), 5000);
    expect(pressed()).toEqual(['✓ Guessed']);

    replies.detail = lost;
    button('Misread it')!.click();
    await vi.waitFor(() => expect(element.textContent).toContain('Your choice may not be saved.'), 5000);
    expect(alert()).toContain('Could not reach the app.');
    expect(pressed()).toEqual([]);

    replies.change = () => Response.json(card(1));
    button('Guessed')!.click(); // also the one that showed before
    await vi.waitFor(() => expect(alert()).toBeUndefined());
    expect(pressed()).toEqual(['✓ Guessed']);
    expect(element.textContent).not.toContain('may not be saved');
  }, 15_000);

  describe('a note that is not saved yet', () => {
    const unsaved = 'Your note (not saved yet)';
    type Page = Awaited<ReturnType<typeof show>>;
    const field = (page: Page) => page.element.querySelector('textarea')!;
    const label = (page: Page) => text(page.element.querySelector('form label span'));
    const type = (page: Page, value: string) => {
      field(page).value = value;
      field(page).dispatchEvent(new Event('input'));
    };
    /** Leaves for the notebook and opens a mistake again, which now has this note on the server. */
    const reopen = async (page: Page, note: string | null, url = '/mistakes/q-1') => {
      await page.router.navigateByUrl('/mistakes');
      replies.detail = () => Response.json(detail({ note }));
      await page.router.navigateByUrl(url);
      await vi.waitFor(() => expect(text(page.element.querySelector('h1'))).toBe('Your mistake'));
    };

    test('is back in the field of its mistake, wins over the saved one, and is sent only by a tap', async () => {
      const page = await show({ note: 'Old note' });
      expect(label(page)).toBe('Your note');
      type(page, 'New note');
      await vi.waitFor(() => expect(label(page)).toBe(unsaved));
      await reopen(page, 'From my phone');
      expect([field(page).value, label(page)]).toEqual(['New note', unsaved]);
      await reopen(page, null, '/mistakes/q-2');
      expect([field(page).value, label(page)]).toEqual(['', 'Your note']);
      await reopen(page, 'From my phone');
      expect(sentBy('PATCH')).toEqual([]);

      page.button('Save note')!.click();
      await vi.waitFor(() => expect(label(page)).toBe('Your note'));
      expect(sentBy('PATCH').map((s) => s.body)).toEqual([{ note: 'New note' }]);
      expect(localStorage).toHaveLength(0);
      await reopen(page, 'Changed later');
      expect([field(page).value, label(page)]).toEqual(['Changed later', 'Your note']);
    });

    test('is not marked, or kept, when it equals the saved one', async () => {
      const page = await show({ note: 'Old note' });
      type(page, 'Old');
      await vi.waitFor(() => expect(label(page)).toBe(unsaved));
      type(page, 'Old note ');
      await vi.waitFor(() => expect(label(page)).toBe('Your note'));
      expect(localStorage).toHaveLength(0);
      type(page, ''); // clearing it is a change too
      await reopen(page, 'Old note');
      expect([field(page).value, label(page)]).toEqual(['', unsaved]);
      await reopen(page, null); // it was saved, but the reply was lost
      expect([field(page).value, label(page)]).toEqual(['', 'Your note']);
      expect(localStorage).toHaveLength(0);
    });

    test('stays when saving fails, and when she types on while it is saved', async () => {
      const page = await show({ note: 'Old note' });
      replies.change = refused('invalid', 400);
      type(page, 'New note');
      page.button('Save note')!.click();
      await vi.waitFor(() => expect(page.alert()).toBeDefined());
      expect(label(page)).toBe(unsaved);
      await reopen(page, 'Old note');
      expect(field(page).value).toBe('New note');

      let answer!: (response: Response) => void;
      replies.change = () => new Promise((resolve) => (answer = resolve));
      page.button('Save note')!.click();
      await vi.waitFor(() => expect(sentBy('PATCH')).toHaveLength(2));
      type(page, 'Old note'); // no longer the saved one, once the reply is here
      answer(Response.json(card(1)));
      await vi.waitFor(() => expect(page.button('Save note')).toBeDefined());
      expect(label(page)).toBe(unsaved);
      await reopen(page, 'New note');
      expect([field(page).value, label(page)]).toEqual(['Old note', unsaved]);
    });

    test('is dropped if she left while it was saved, but not what she typed since', async () => {
      const page = await show();
      const answers: ((response: Response) => void)[] = [];
      replies.change = () => new Promise((resolve) => answers.push(resolve));
      type(page, 'First');
      page.button('Save note')!.click();
      await vi.waitFor(() => expect(answers).toHaveLength(1));
      await reopen(page, null);
      type(page, 'Second');
      answers[0]!(Response.json(card(1)));
      await new Promise((resolve) => setTimeout(resolve, 20));
      await reopen(page, 'First');
      expect(field(page).value).toBe('Second');

      page.button('Save note')!.click();
      await vi.waitFor(() => expect(answers).toHaveLength(2));
      await page.router.navigateByUrl('/mistakes');
      answers[1]!(Response.json(card(1)));
      await vi.waitFor(() => expect(localStorage).toHaveLength(0));
    });

    test('never shows for another person, and is back when she signs in again', async () => {
      /** This person opens the app in the same browser. */
      const opens = async (person: string, note: string) => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
        token = tokenOf(person);
        return show({ note });
      };
      type(await show({ note: 'Old note' }), 'Only for me');
      const theirs = await opens('other-id', 'Their note');
      expect([field(theirs).value, label(theirs)]).toEqual(['Their note', 'Your note']);
      const hers = await opens('her-id', 'Old note');
      expect([field(hers).value, label(hers)]).toEqual(['Only for me', unsaved]);
      const stored = JSON.stringify(Object.entries(localStorage));
      expect(stored).toContain('Only for me');
      expect(stored).not.toMatch(/@|head\.|sign/);
    });

    test('is back after her sign-in ended, also when the browser refuses storage', async () => {
      const no = () => { throw new DOMException('refused', 'SecurityError'); };
      vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
      const startAgain = vi.spyOn(TestBed.inject(Auth), 'startAgain').mockReturnValue();
      const session = TestBed.inject(Session);
      const page = await show({ note: 'Old note' });
      type(page, 'Only for me');
      token = null;
      replies.change = refused('signed_out', 401);
      page.button('Save note')!.click();
      await vi.waitFor(() => expect(session.state().status).toBe('signed-out'));
      token = tokenOf('her-id');
      await session.load();
      await reopen(page, 'Old note');
      expect([field(page).value, label(page)]).toEqual(['Only for me', unsaved]);
      expect(startAgain).not.toHaveBeenCalled();
    });

    test('on its way when she opens another mistake, leaves that one alone', async () => {
      const page = await show({ note: 'Old note' });
      const answers: ((response: Response) => void)[] = [];
      replies.change = () => new Promise((resolve) => answers.push(resolve));
      const cases: [Reply, string][] = [[() => Response.json(card(1)), 'Old note'], [refused('invalid', 400), 'For the first']];
      for (const [reply, back] of cases) {
        type(page, 'For the first');
        page.button('Save note')!.click();
        await vi.waitFor(() => expect(answers).toHaveLength(1));
        replies.detail = () => Response.json(detail({ questionId: 'q-2', stem: 'Stem 2', note: 'Second' }));
        await page.router.navigateByUrl('/mistakes/q-2'); // the same component, with another question
        await vi.waitFor(() => expect(field(page)?.value).toBe('Second'));
        expect(page.button('Save note')).toBeDefined(); // not "Saving…"
        type(page, 'For the second');
        answers.pop()!(await reply(''));
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect([field(page).value, label(page), page.alert()]).toEqual(['For the second', unsaved, undefined]);
        expect(page.element.querySelector('form [role=status]')!.textContent).toBe('');
        expect(Object.values(localStorage)).toContain('For the second');
        replies.detail = () => Response.json(detail({ note: 'Old note' }));
        await page.router.navigateByUrl('/mistakes/q-1');
        await vi.waitFor(() => expect(field(page)?.value).toBe(back)); // only a saved one is gone
        localStorage.clear();
      }
    });
  });

  describe('when the sign-in changes while the page is open', () => {
    const tap = async (what: string) => {
      const page = await show({ note: 'Old note' });
      const startAgain = vi.spyOn(TestBed.inject(Auth), 'startAgain').mockReturnValue();
      const field = page.element.querySelector('textarea')!;
      field.value = 'Only for me';
      field.dispatchEvent(new Event('input'));
      return { page, startAgain, now: () => {
        TestBed.inject(Auth).forgetToken(); // its 10 minutes are over
        page.button(what)!.click();
      } };
    };

    test.each(['Save note', 'Guessed'])('to another person, "%s" sends nothing and the app starts again', async (what) => {
      const { startAgain, now } = await tap(what);
      token = tokenOf('other-id');
      now();
      await vi.waitFor(() => expect(startAgain).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(sentBy('PATCH')).toEqual([]);
      expect(Object.values(localStorage)).toEqual(['Only for me']);
    });

    test.each(['Save note', 'Guessed'])('to a new token of her own, "%s" just saves', async (what) => {
      const { page, startAgain, now } = await tap(what);
      token = tokenOf('her-id').replace('.sign', '.new');
      now();
      await vi.waitFor(() => expect(sentBy('PATCH')).toHaveLength(1));
      await vi.waitFor(() => expect(page.element.querySelector('form [aria-disabled=true], app-miss-reason [aria-disabled=true]')).toBeNull());
      expect(page.alert()).toBeUndefined();
      expect(startAgain).not.toHaveBeenCalled();
    });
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
