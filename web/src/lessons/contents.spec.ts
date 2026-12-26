import { lessons, type LessonInfo } from '../../../shared/lessons';
import type { Step } from '../app/lessons/step-kinds';
import type { Bar } from '../app/lessons/steps/bars';
import { asksOf, gapsBetween } from '../app/lessons/steps/gaps';
import { layouts } from '../app/lessons/steps/venn';
import { contents } from './contents';

const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Every text in a step, however deep, so that a new kind of step is checked too. */
const textsIn = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value ? Object.values(value).flatMap(textsIn) : [];
};

const isPair = (text: string) => /^[^\s:][^:]* : [^\s:][^:]*$/.test(text);
/** 2 different texts or more, at most `most`, of which one is right. */
const isChoice = (choices: { text: string }[], right: number, most = 3) =>
  choices.length >= 2 && choices.length <= most && new Set(choices.map(({ text }) => text)).size === choices.length && right === 1;

/** General Information: every fact in a lesson needs an official source. */
const needSources = ['constitution', 'ra-6713', 'human-rights', 'environment'];

/** What is wrong with a lesson (PLAN section 7). */
function problemsIn({ slug, topic, skills, minutes }: LessonInfo, steps: readonly Step[]): string[] {
  const problems: string[] = [];
  const check = (good: unknown, problem: string) => good || problems.push(problem);
  check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 100, 'slug');
  check(minutes >= 5 && minutes <= 8, 'minutes');
  check(steps.length <= 100, 'too many steps');
  check(steps.at(-1)?.kind === 'recap' && steps.filter((s) => s.kind === 'recap').length === 1, 'recap');
  const sources = steps.flatMap((step) => (step.kind === 'recap' ? (step.sources ?? []) : []));
  check(!needSources.includes(topic) || sources.length > 0, 'no source');
  check(sources.every(({ title, url, locator }) => title.trim() && locator.trim() && /^https:\/\/\S+$/.test(url)), 'source');
  for (const [index, step] of steps.entries()) {
    const name = `step ${index + 1}`;
    for (const text of textsIn(step)) check(text.trim() !== '' && wordsIn(text) <= 40, `${name}: text`);
    if (step.kind === 'practice') check(skills.includes(step.skill) && step.count >= 1 && step.count <= 50, `${name}: practice`);
    if (step.kind === 'argument') {
      check(wordsIn(`${step.prompt} ${step.reason} ${step.conclusion}`) <= 40, `${name}: argument`);
      check(new Set(step.ideas.map(({ falls }) => falls)).size === 2, `${name}: one falls and one stands`);
      for (const { text, opposite, feedback } of step.ideas)
        check(text !== opposite && wordsIn(`${text} ${opposite} ${feedback}`) <= 40, `${name}: idea`);
    }
    if (step.kind === 'relation') {
      const { prompt, pair, sentences, pairs } = step;
      check(isPair(pair) && wordsIn(`${prompt} ${pair}`) <= 40, `${name}: relation`);
      check(isChoice(sentences, sentences.filter(({ exact }) => exact).length), `${name}: one exact sentence`);
      check(isChoice(pairs, pairs.filter(({ fits }) => fits).length), `${name}: one pair fits`);
      for (const { text, feedback } of sentences) check(wordsIn(`${text} ${feedback}`) <= 40, `${name}: sentence`);
      for (const { text, sentence, feedback } of pairs)
        check(isPair(text) && wordsIn(`${text} ${sentence} ${feedback}`) <= 40, `${name}: pair`);
    }
    if (step.kind === 'venn') {
      const { prompt, facts, drawing, circles, someone, conclusions } = step;
      const longest = drawing === 'inside' ? [13, 10, 13] : [13, 13, 13]; // or a name crosses a line of the drawing
      check(new Set(circles).size === 3 && circles.every((c, i) => c.length <= longest[i]!), `${name}: circles`);
      const meet = layouts[drawing].places.some((place) => someone.in.every((circle) => place.in.includes(circle)));
      check(someone.in[0] !== someone.in[1] && meet, `${name}: someone`);
      check(wordsIn(`${prompt} ${facts.join(' ')} ${someone.text}`) <= 40, `${name}: venn`);
      check(new Set(conclusions.map(({ must }) => must)).size === 2, `${name}: one must be true and one could be false`);
      for (const { text, feedback } of conclusions) check(wordsIn(`${text} ${feedback}`) <= 40, `${name}: conclusion`);
    }
    if (step.kind === 'switch') {
      const { prompt, rule, parts, sightings } = step;
      check(wordsIn(`${prompt} ${rule}`) <= 40, `${name}: switch`);
      check(parts.every(({ named, other }) => named !== other), `${name}: states`);
      // The first part named, or the second one not: only then one allowed case is left.
      check(new Set(sightings.map(({ part, named }) => (part === 0) === named)).size === 2, `${name}: one can tell and one can't`);
      check(new Set(sightings.map(({ part, named }) => `${part} ${named}`)).size === sightings.length, `${name}: a sighting twice`);
      for (const { text, feedback } of sightings) check(wordsIn(`${text} ${feedback}`) <= 40, `${name}: sighting`);
    }
    if (step.kind === 'bars') {
      const { prompt, bars, asks } = step;
      const drawings = [bars, ...asks.flatMap(({ choices }) => choices.flatMap((choice) => (choice.bars ? [choice.bars] : [])))];
      check(wordsIn(`${prompt} ${bars.map(({ text }) => text).join(' ')}`) <= 40, `${name}: bars`);
      check(bars.length <= 4 && drawings.every(({ length }) => length === bars.length), `${name}: number of bars`);
      check(drawings.flat().every(({ text }) => text.length <= 26), `${name}: long text of a bar`);
      check(drawings.flat().every(({ size, pieces, filled }) => size >= 0 && filled >= 0 && filled <= pieces && pieces >= 1 && pieces <= 15), `${name}: pieces`);
      for (const { question, choices } of asks) {
        check(isChoice(choices, choices.filter(({ right }) => right).length), `${name}: one right choice`);
        for (const { text, feedback } of choices) check(wordsIn(`${question} ${text} ${feedback}`) <= 40, `${name}: choice`);
      }
    }
    if (step.kind === 'gaps') {
      const { prompt, terms, gap } = step;
      check(wordsIn(`${prompt} ${terms.join(' ')}`) <= 40, `${name}: gaps`);
      check(terms.length === 5 && [...terms, terms.at(-1)! + gap].every((term) => term >= 0 && term < 100), `${name}: terms`);
      check(gapsBetween(terms).every((known) => Math.abs(known) < 10) && step.gaps.every(({ value }) => Math.abs(value) < 100), `${name}: long gap`);
      for (const { question, choices } of asksOf(step)) {
        check(isChoice(choices, choices.filter(({ right }) => right).length), `${name}: one right choice`);
        for (const { text, feedback } of choices) check(wordsIn(`${question} ${text} ${feedback}`) <= 40, `${name}: choice`);
      }
    }
    if (step.kind === 'order') {
      const { prompt, given, line, asks } = step;
      const choices = asks.flatMap(({ choices }) => choices);
      check(wordsIn(`${prompt} ${(given ?? line).join(' ')}`) <= 40, `${name}: order`);
      check([3, 4].includes(line.length) && choices.every((choice) => !choice.line || choice.line.length === line.length), `${name}: places`);
      const last = choices.filter((choice) => choice.right && choice.line).at(-1)?.line ?? line;
      check(!last.includes('?'), `${name}: an open place at the end`);
      if (given && last.every((part) => /^\d$/.test(part)))
        check([...last].sort().join() === given.map((_, index) => index + 1).join(), `${name}: each number once`);
      for (const { question, choices } of asks) {
        check(isChoice(choices, choices.filter(({ right }) => right).length, 4), `${name}: one right choice`);
        for (const { text, feedback } of choices) check(wordsIn(`${question} ${text} ${feedback}`) <= 40, `${name}: choice`);
      }
    }
    if (step.kind === 'highlight') {
      const { prompt, text, asks } = step;
      check(wordsIn(`${prompt} ${text.join(' ')}`) <= 40, `${name}: highlight`);
      check(!!asks[0]?.choices.some((choice) => 'at' in choice), `${name}: no place in the first question`);
      for (const { question, choices } of asks) {
        check(choices.every((choice) => !('at' in choice) || text[choice.at] !== undefined), `${name}: place`);
        const named = choices.map((choice) => ({ text: 'at' in choice ? `place ${choice.at}` : choice.text }));
        check(isChoice(named, choices.filter(({ right }) => right).length, 4), `${name}: one right choice`);
        for (const choice of choices)
          check(wordsIn(`${question} ${'at' in choice ? text[choice.at] : choice.text} ${choice.feedback}`) <= 40, `${name}: choice`);
      }
    }
    if (step.kind === 'scenario') {
      const { prompt, facts, asks } = step;
      const now = facts.map(({ text }) => text);
      check(facts.length >= 2 && facts.length <= 4 && new Set(facts.map(({ name }) => name)).size === facts.length, `${name}: facts`);
      check(wordsIn(`${prompt} ${facts.map(({ name, text }) => `${name} ${text}`).join(' ')}`) <= 40, `${name}: scenario`);
      check(!asks[0]?.change && asks.some(({ change }) => change), `${name}: when it changes`);
      for (const { question, change, choices } of asks) {
        check(!change || (now[change.fact] !== undefined && now[change.fact] !== change.text), `${name}: change`);
        if (change) now[change.fact] = change.text;
        check(isChoice(choices, choices.filter(({ right }) => right).length), `${name}: one right choice`);
        for (const { text, feedback } of choices) check(wordsIn(`${question} ${text} ${feedback}`) <= 40, `${name}: choice`);
      }
    }
    if (step.kind !== 'sorter') continue;
    check(step.item === undefined || /^\S+$/.test(step.item), `${name}: item is one word`);
    check(step.items.length > 0 && new Set(step.buckets).size === step.buckets.length, `${name}: sorter`);
    for (const item of step.items) {
      check(step.buckets[item.bucket] !== undefined, `${name}: bucket`);
      check(wordsIn(`${item.text} ${item.feedback}`) <= 40, `${name}: item`);
    }
  }
  return problems;
}

test('every slug is used once', () => {
  expect(new Set(lessons.map(({ slug }) => slug)).size).toBe(lessons.length);
});

test.each(lessons.map((lesson) => [lesson.slug, lesson] as const))('%s follows the rules for a lesson', (slug, lesson) => {
  expect(problemsIn(lesson, contents[slug])).toEqual([]);
});

test('the rules find a bad lesson', () => {
  const bar = (change: Partial<Bar> = {}): Bar => ({ text: 'T', size: 1, pieces: 1, filled: 1, ...change });
  const bad: LessonInfo = { slug: 'Bad slug', topic: 't', skills: ['a'], title: 'T', minutes: 9 };
  const steps: Step[] = [
    { kind: 'recap', text: 'word '.repeat(41) },
    { kind: 'practice', skill: 'b', count: 3 },
    { kind: 'sorter', prompt: 'P', item: 'Two words', buckets: ['One', 'Two'], items: [{ text: 'A', bucket: 2, feedback: '' }] },
    {
      kind: 'argument', prompt: 'word '.repeat(20), reason: 'word '.repeat(20), conclusion: 'C',
      ideas: [
        { text: 'Same', opposite: 'Same', falls: true, feedback: 'F' },
        { text: 'A', opposite: 'word '.repeat(20), falls: true, feedback: 'word '.repeat(20) },
      ],
    },
    {
      kind: 'relation', prompt: 'P', pair: 'A and B',
      sentences: [
        { text: 'Same', exact: true, feedback: 'F' },
        { text: 'Same', exact: false, feedback: 'word '.repeat(40) },
      ],
      pairs: [
        { text: 'a : b', sentence: 'S', fits: true, feedback: 'F' },
        { text: 'c: d', sentence: 'S', fits: true, feedback: 'F' },
        { text: 'e : f', sentence: 'word '.repeat(20), fits: false, feedback: 'word '.repeat(20) },
      ],
    },
    {
      kind: 'relation', prompt: 'word '.repeat(38), pair: 'A : B',
      sentences: [{ text: 'One', exact: true, feedback: 'F' }],
      pairs: [1, 2, 3, 4].map((n) => ({ text: `a : ${n}`, sentence: 'S', fits: n === 1, feedback: 'F' })),
    },
    {
      kind: 'venn', prompt: 'word '.repeat(38), facts: ['F', 'G'], drawing: 'inside', circles: ['Same', 'Same', 'C'],
      someone: { text: 'S', in: [1, 1] }, places: ['1', '2', '3', '4', '5'],
      conclusions: [
        { text: 'A', must: true, feedback: 'word '.repeat(40) },
        { text: 'B', must: true, feedback: 'F' },
      ],
    },
    {
      kind: 'venn', prompt: 'P', facts: ['F', 'G'], drawing: 'inside', circles: ['Thirteen char', 'Eleven char', 'C'],
      someone: { text: 'S', in: [0, 2] }, places: ['1', '2', '3', '4', '5'],
      conclusions: [{ text: 'A', must: true, feedback: 'F' }, { text: 'B', must: false, feedback: 'F' }],
    },
    {
      kind: 'venn', prompt: 'P', facts: ['F', 'G'], drawing: 'apart', circles: ['Thirteen char', 'Eleven char', 'C'],
      someone: { text: 'S', in: [0, 1] }, places: ['1', '2', '3', '4', '5'],
      conclusions: [{ text: 'A', must: true, feedback: 'F' }, { text: 'B', must: false, feedback: 'F' }],
    },
    {
      kind: 'switch', prompt: 'word '.repeat(20), rule: 'word '.repeat(21), cases: ['1', '2', '3', '4'],
      parts: [{ name: 'A', named: 'on', other: 'off' }, { name: 'B', named: 'same', other: 'same' }],
      sightings: [
        { text: 'S', part: 0, named: true, feedback: 'word '.repeat(40) },
        { text: 'T', part: 0, named: true, feedback: 'F' },
      ],
    },
    {
      kind: 'bars', prompt: 'word '.repeat(39), bars: [bar(), bar({ text: 'Twenty-seven letters, in all' })],
      asks: [
        { question: 'Q', choices: [{ text: 'A', right: true, feedback: 'F', bars: [bar()] }, { text: 'A', right: false, feedback: 'F' }] },
        { question: 'word '.repeat(20), choices: [{ text: 'A', right: true, feedback: 'word '.repeat(20) }, { text: 'B', right: true, feedback: 'F' }] },
      ],
    },
    ...[{ pieces: 16 }, { pieces: 2, filled: 2.5 }, { filled: -1 }, { size: -1 }].map((wrong): Step => ({
      kind: 'bars', prompt: 'P', bars: [bar()],
      asks: [{ question: 'Q', choices: [{ text: 'A', right: true, feedback: 'F', bars: [bar(wrong)] }, { text: 'B', right: false, feedback: 'F' }] }],
    })),
    {
      kind: 'gaps', prompt: 'word '.repeat(37), terms: [1, 2, 13, 14], gap: 2,
      gaps: [{ value: 2, feedback: 'F' }, { value: 2, feedback: 'F' }],
      next: [{ value: 15, feedback: 'word '.repeat(34) }, { value: 17, feedback: 'F' }],
    },
    {
      kind: 'gaps', prompt: 'P', terms: [70, 77, 84, 91, 98], gap: 7,
      gaps: [{ value: 7, feedback: 'F' }, { value: 100, feedback: 'F' }],
      next: [{ value: 105, feedback: 'F' }, { value: 98, feedback: 'F' }],
    },
    {
      kind: 'order', prompt: 'word '.repeat(39), line: ['a', '?'],
      asks: [
        { question: 'word '.repeat(20), choices: [{ text: 'A', right: true, feedback: 'word '.repeat(20), line: ['a', 'b', '?'] }] },
        { question: 'Q', choices: [1, 2, 3, 4, 5].map((n) => ({ text: `${n}`, right: n === 1, feedback: 'F' })) },
      ],
    },
    {
      kind: 'order', prompt: 'word '.repeat(38), given: ['One', 'Two', 'Three'], line: ['?', '?', '?'],
      asks: [{ question: 'Q', choices: [{ text: 'A', right: true, feedback: 'F', line: ['1', '2', '2'] }, { text: 'A', right: false, feedback: 'F' }] }],
    },
    {
      kind: 'highlight', prompt: 'word '.repeat(39), text: ['One', 'Two'],
      asks: [
        { question: 'Q', choices: [{ text: 'A', right: true, feedback: 'F' }, { text: 'B', right: false, feedback: 'F' }] },
        { question: 'Q', choices: [{ at: 0, right: true, feedback: 'F' }, { at: 0, right: false, feedback: 'F' }] },
        { question: 'word '.repeat(20), choices: [{ at: 1, right: true, feedback: 'word '.repeat(20) }, { at: 2, right: true, feedback: 'F' }] },
      ],
    },
    {
      kind: 'highlight', prompt: 'P', text: ['1', '2', '3', '4', '5'],
      asks: [{ question: 'Q', choices: [0, 1, 2, 3, 4].map((at) => ({ at, right: at === 0, feedback: 'F' })) }],
    },
    {
      kind: 'scenario', prompt: 'word '.repeat(37), facts: [{ name: 'Same', text: 'One' }, { name: 'Same', text: 'Two' }],
      asks: [
        { question: 'Q', change: { fact: 0, text: 'New' }, choices: [{ text: 'A', right: true, feedback: 'F' }, { text: 'A', right: false, feedback: 'F' }] },
        { question: 'word '.repeat(20), change: { fact: 0, text: 'New' }, choices: [{ text: 'A', right: true, feedback: 'word '.repeat(20) }, { text: 'B', right: false, feedback: 'F' }] },
        { question: 'Q', change: { fact: 2, text: 'New' }, choices: [1, 2, 3, 4].map((n) => ({ text: `${n}`, right: n === 1, feedback: 'F' })) },
      ],
    },
    {
      kind: 'scenario', prompt: 'P', facts: [{ name: 'A', text: 'One' }],
      asks: [{ question: 'Q', choices: [{ text: 'A', right: true, feedback: 'F' }, { text: 'B', right: false, feedback: 'F' }] }],
    },
  ];
  expect(problemsIn(bad, steps)).toEqual([
    'slug', 'minutes', 'recap', 'step 1: text', 'step 2: practice', 'step 3: text', 'step 3: item is one word', 'step 3: bucket',
    'step 4: argument', 'step 4: one falls and one stands', 'step 4: idea', 'step 4: idea',
    'step 5: relation', 'step 5: one exact sentence', 'step 5: one pair fits', 'step 5: sentence', 'step 5: pair', 'step 5: pair',
    'step 6: relation', 'step 6: one exact sentence', 'step 6: one pair fits',
    'step 7: circles', 'step 7: someone', 'step 7: venn', 'step 7: one must be true and one could be false', 'step 7: conclusion',
    'step 8: circles', 'step 9: someone',
    'step 10: switch', 'step 10: states', "step 10: one can tell and one can't", 'step 10: a sighting twice', 'step 10: sighting',
    'step 11: bars', 'step 11: number of bars', 'step 11: long text of a bar', 'step 11: one right choice', 'step 11: one right choice', 'step 11: choice',
    'step 12: pieces', 'step 13: pieces', 'step 14: pieces', 'step 15: pieces',
    'step 16: gaps', 'step 16: terms', 'step 16: long gap', 'step 16: one right choice', 'step 16: one right choice', 'step 16: choice',
    'step 17: terms', 'step 17: long gap',
    'step 18: order', 'step 18: places', 'step 18: an open place at the end', 'step 18: one right choice', 'step 18: choice', 'step 18: one right choice',
    'step 19: order', 'step 19: each number once', 'step 19: one right choice',
    'step 20: highlight', 'step 20: no place in the first question', 'step 20: one right choice', 'step 20: place', 'step 20: one right choice', 'step 20: choice',
    'step 21: one right choice',
    'step 22: facts', 'step 22: scenario', 'step 22: when it changes', 'step 22: one right choice', 'step 22: change', 'step 22: choice', 'step 22: change', 'step 22: one right choice',
    'step 23: facts', 'step 23: when it changes',
  ]);
});

test.each(needSources)('the rules find a lesson in %s without an official source', (topic) => {
  const lesson: LessonInfo = { slug: 'good', topic, skills: ['a'], title: 'T', minutes: 8 };
  const source = { title: 'Law', url: 'https://example.com/law', locator: 'Section 1' };
  const problemsWith = (sources?: (typeof source)[]) => problemsIn(lesson, [{ kind: 'recap', text: 'T', ...(sources && { sources }) }]);
  expect(problemsWith([source])).toEqual([]);
  expect([problemsWith(), problemsWith([])]).toEqual([['no source'], ['no source']]);
  for (const wrong of [{ url: 'http://example.com/law' }, { title: ' ' }, { locator: ' ' }])
    expect(problemsWith([source, { ...source, ...wrong }])).toContain('source');
});
