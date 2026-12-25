import { lessons, type LessonInfo } from '../../../shared/lessons';
import type { Step } from '../app/lessons/step-kinds';
import { contents } from './contents';

const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Every text in a step, however deep, so that a new kind of step is checked too. */
const textsIn = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value ? Object.values(value).flatMap(textsIn) : [];
};

/** What is wrong with a lesson (PLAN section 7). */
function problemsIn({ slug, skills, minutes }: LessonInfo, steps: readonly Step[]): string[] {
  const problems: string[] = [];
  const check = (good: boolean, problem: string) => good || problems.push(problem);
  check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 100, 'slug');
  check(minutes >= 5 && minutes <= 8, 'minutes');
  check(steps.length <= 100, 'too many steps');
  check(steps.at(-1)?.kind === 'recap' && steps.filter((s) => s.kind === 'recap').length === 1, 'recap');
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
    if (step.kind !== 'sorter') continue;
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
  const bad: LessonInfo = { slug: 'Bad slug', topic: 't', skills: ['a'], title: 'T', minutes: 9 };
  const steps: Step[] = [
    { kind: 'recap', text: 'word '.repeat(41) },
    { kind: 'practice', skill: 'b', count: 3 },
    { kind: 'sorter', prompt: 'P', buckets: ['One', 'Two'], items: [{ text: 'A', bucket: 2, feedback: '' }] },
    {
      kind: 'argument', prompt: 'word '.repeat(20), reason: 'word '.repeat(20), conclusion: 'C',
      ideas: [
        { text: 'Same', opposite: 'Same', falls: true, feedback: 'F' },
        { text: 'A', opposite: 'word '.repeat(20), falls: true, feedback: 'word '.repeat(20) },
      ],
    },
  ];
  expect(problemsIn(bad, steps)).toEqual([
    'slug', 'minutes', 'recap', 'step 1: text', 'step 2: practice', 'step 3: text', 'step 3: bucket',
    'step 4: argument', 'step 4: one falls and one stands', 'step 4: idea', 'step 4: idea',
  ]);
});
