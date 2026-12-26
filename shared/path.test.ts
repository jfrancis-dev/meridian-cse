import { expect, test } from 'vitest';
import { bossState, nextTopic, type BossFacts, type BossState } from './path.js';

const facts: BossFacts = { beaten: false, newest: null, today: '2027-01-05', live: 100, answers: 20, needsLesson: false };
const open = { finishedOn: null, answered: 4 };
const lost = { finishedOn: '2027-01-05', answered: 10 };
const before = { finishedOn: '2027-01-04', answered: 10 };

test.each<[string, Partial<BossFacts>, BossState]>([
  ['20 answers', {}, 'ready'],
  ['19 answers', { answers: 19 }, 'closed'],
  ['no answer', { answers: 0 }, 'closed'],
  ['20 answers without its lesson', { needsLesson: true }, 'closed'],
  ['10 live questions', { live: 10 }, 'ready'],
  ['9 live questions', { live: 9 }, 'none'],
  ['9 live questions, and too few answers', { live: 9, answers: 3, needsLesson: true }, 'none'],
  ['an open one', { newest: open }, 'open'],
  ['an open one, with all answered', { newest: { finishedOn: null, answered: 10 } }, 'open'],
  ['an open one, in a topic that ran dry', { newest: open, live: 0 }, 'open'],
  ['a loss today', { newest: lost }, 'waiting'],
  ['a loss today, in a topic that ran dry', { newest: lost, live: 0 }, 'waiting'],
  ['a loss today with a withdrawn question', { newest: { ...lost, answered: 9 } }, 'ready'],
  ['a loss yesterday', { newest: before }, 'ready'],
  ['a loss yesterday, in a topic that ran dry', { newest: before, live: 9 }, 'none'],
  ['a try before the topic got a lesson', { newest: before, needsLesson: true, answers: 10 }, 'ready'],
  ['a win', { beaten: true, newest: lost }, 'beaten'],
  ['a win, whatever came later', { beaten: true, newest: open, live: 0, answers: 0, needsLesson: true }, 'beaten'],
])('the boss after %s', (_name, change, state) => expect(bossState({ ...facts, ...change })).toBe(state));

test('the next topic is the first with an open boss, or else the first whose boss waits', () => {
  const next = (...states: BossState[]) => nextTopic(states.map((boss, i) => ({ id: `t-${i}`, boss })));
  expect(next('beaten', 'closed', 'ready', 'open', 'open')).toBe('t-3');
  expect(next('beaten', 'waiting', 'none', 'closed', 'ready')).toBe('t-3');
  expect(next('waiting', 'ready', 'closed')).toBe('t-1');
  expect(next('beaten', 'waiting', 'none')).toBeNull();
  expect(next()).toBeNull();
});
