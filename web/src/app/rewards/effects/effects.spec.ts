import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Feedback } from '../../../../../shared/quiz';
import { Moments, type Moment } from '../../moments';
import { Effects } from './effects';
import { Sounds } from './sounds';

const feedback: Feedback = {
  correct: true, chosen: 3, answer: 3, rationales: {}, solution: '', trap: null, source: null, xp: 0, card: null, review: null, reason: null,
};
const correct: Moment = { kind: 'correct', feedback };
const missed: Moment = { kind: 'missed', feedback: { ...feedback, correct: false } };
const play = vi.fn();
const wake = vi.fn();
const handleError = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  for (const mock of [play, wake, handleError]) mock.mockReset();
  TestBed.configureTestingModule({
    providers: [{ provide: ErrorHandler, useValue: { handleError } }, { provide: Sounds, useValue: { play, wake } }],
  });
  TestBed.inject(Effects).start();
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const overlay = () => document.querySelector('app-effect-view')!;
/** The size and texts of the effect that shows now, or null. */
function shown() {
  TestBed.tick();
  const effect = overlay().querySelector('.small, .medium, .big');
  return effect && [effect.className, ...[...effect.querySelectorAll('p')].map((p) => p.textContent)].join(' ');
}
async function report(...moments: Moment[]) {
  for (const moment of moments) TestBed.inject(Moments).report(moment);
  await vi.advanceTimersByTimeAsync(0);
  return shown();
}
const after = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  return shown();
};

test('the tick comes inside the tap, and draws nothing', () => {
  TestBed.inject(Moments).report({ kind: 'picked' });
  expect(play.mock.calls).toEqual([['tick']]);
  expect(shown()).toBeNull();
});

test('a small and a medium effect are gone after less than 1 s, a big one after 2.5 s', async () => {
  expect(await report(missed)).toBe('small New card to beat');
  expect(await after(850)).toBe('small New card to beat');
  expect(await after(100)).toBeNull();
  expect(await report({ kind: 'lessonDone' })).toBe('medium Lesson finished');
  expect(await after(950)).toBeNull();
  expect(await report({ kind: 'planDone' })).toBe("big Today's plan is done");
  expect(await after(2450)).not.toBeNull();
  expect(await after(100)).toBeNull();
});

test('moments of one tick give one effect and one sound', async () => {
  expect(await report(correct, { kind: 'mastered' })).toBe('big Gold card');
  expect(play.mock.calls).toEqual([['big', 1]]);
  expect(await after(2550)).toBeNull();
  expect(await report(correct)).toBe('small 2 in a row'); // that answer counted too
  expect(play).toHaveBeenLastCalledWith('correct', 2);
});

test('a small one replaces a small one at once, and gets its whole time', async () => {
  await report(missed);
  await after(600);
  expect(await report({ kind: 'cracked' })).toBe('medium Cracked');
  expect(await after(600)).toBe('medium Cracked');
  expect(await after(350)).toBeNull();
});

test('a small one is dropped while a big one shows', async () => {
  await report({ kind: 'mastered' });
  expect(await report(missed)).toBe('big Gold card');
  expect(play).toHaveBeenCalledTimes(1);
  expect(await after(2550)).toBeNull();
});

test('big ones wait for each other, and for a small one', async () => {
  await report(correct, { kind: 'mastered' });
  await after(300);
  expect(await report({ kind: 'levelUp' })).toBe('big Gold card');
  expect(play).toHaveBeenCalledTimes(1);
  expect(await after(2250)).toBe('big Level up');
  expect(play).toHaveBeenCalledTimes(2);
  expect(await after(2550)).toBeNull();

  await report(missed);
  expect(await report({ kind: 'levelUp' })).toBe('small New card to beat');
  expect(await after(950)).toBe('big Level up');
});

test('when she leaves a practice its effects end, and only a new level follows her', async () => {
  await report(correct);
  expect(await report({ kind: 'left' })).toBeNull();
  await report(missed);
  await report({ kind: 'mastered' }); // waits
  play.mockClear();
  expect(await report({ kind: 'left' })).toBeNull();
  expect(await after(3000)).toBeNull();
  expect(play).not.toHaveBeenCalled();

  await report({ kind: 'mastered' });
  await report({ kind: 'levelUp' });
  await report({ kind: 'mastered' });
  expect(await report({ kind: 'left' })).toBe('big Level up');
  expect(await report({ kind: 'left' })).toBe('big Level up');
  expect(await after(2550)).toBeNull();
});

test.each(['pointerdown', 'keydown'])('%s ends a big one, and still does its work', async (type) => {
  const press = () => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  };
  await report({ kind: 'mastered' });
  await report({ kind: 'levelUp' });
  press();
  expect(shown()).toBe('big Level up');
  press();
  expect(shown()).toBeNull();
  await report(missed);
  press();
  expect(shown()).toBe('small New card to beat');
});

test('the text is announced from an element that is always there, without a second status', async () => {
  const live = overlay().querySelector('[aria-live=polite]')!;
  expect(live.textContent!.trim()).toBe('');
  await report({ kind: 'correct', feedback: { ...feedback, xp: 10 } });
  await report({ kind: 'correct', feedback: { ...feedback, xp: 10 } });
  expect(live.isConnected).toBe(true);
  expect(live.textContent).toContain('2 in a row');
  expect(live.querySelector('.points')!.textContent).toBe('+10 XP');
  expect(live.querySelectorAll('svg:not([aria-hidden=true]), .points:not([aria-hidden=true])')).toHaveLength(0);
  expect(overlay().querySelectorAll('[role=status], button, a, [tabindex]')).toHaveLength(0);
});

describe('the option', () => {
  const animate = vi.fn();
  let option: HTMLButtonElement;
  beforeEach(() => {
    animate.mockReset();
    vi.stubGlobal('matchMedia', undefined);
    option = document.createElement('button');
    option.innerHTML = '<span>Option</span>';
    option.animate = animate;
    option.addEventListener('click', () => TestBed.inject(Moments).report({ kind: 'picked' }));
    document.body.append(option);
  });

  test('springs when the answer is right, also after another click', async () => {
    option.firstElementChild!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(wake).toHaveBeenCalledTimes(1);
    expect(wake.mock.invocationCallOrder[0]!).toBeLessThan(play.mock.invocationCallOrder[0]!);
    document.body.click();
    await report(correct);
    expect(animate).toHaveBeenCalledTimes(1);
    await report(missed);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  test.each<[string, () => void]>([
    ['with reduced motion', () => vi.stubGlobal('matchMedia', () => ({ matches: true }))],
    ['if it has left the page', () => option.remove()],
    ['if the browser cannot', () => Object.assign(option, { animate: undefined })],
  ])('stays still %s, and the effect shows', async (_name, change) => {
    option.click();
    change();
    expect(await report(correct, { kind: 'cracked' })).toBe('medium Cracked');
    expect(await report(correct)).toBe('small 2 in a row');
    expect(animate).not.toHaveBeenCalled();
    expect(handleError).not.toHaveBeenCalled();
  });
});

test('a tick that fails does not reach the one who reports', async () => {
  play.mockImplementation(() => {
    throw new Error('no sound');
  });
  expect(await report({ kind: 'picked' })).toBeNull();
  expect(handleError).toHaveBeenCalledTimes(1);
});
