import type { Step } from '../../app/lessons/step-kinds';

const buckets = ['Must be true', 'Could be true', 'Contradicted'];

export const mustBeTrue: readonly Step[] = [
  {
    kind: 'sorter',
    prompt: 'A passenger is sitting in every seat on the bus, and three more are standing. Sort each conclusion.',
    buckets,
    items: [
      {
        text: 'There are more passengers than seats.',
        bucket: 0,
        feedback: 'Every seat has a passenger, and three more are standing. So there are more passengers than seats.',
      },
      { text: 'It is rush hour.', bucket: 1, feedback: 'Likely, but a bus can be full at any time.' },
      {
        text: 'There is an empty seat at the back.',
        bucket: 2,
        feedback: 'A passenger is sitting in every seat, so this cannot be true.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'A conclusion must be true only when it cannot be false while the given facts are true. Likely is not enough.',
  },
  {
    kind: 'sorter',
    prompt: 'Last year 60% passed. This year 40% passed. Sort each conclusion.',
    buckets,
    items: [
      { text: 'The passing rate fell.', bucket: 0, feedback: '40% is lower than 60%, so this is forced.' },
      {
        text: 'The exam was harder.',
        bucket: 1,
        feedback: 'This could explain the drop, but no reason is given.',
      },
      {
        text: 'Fewer people passed.',
        bucket: 1,
        feedback: 'If many more people took the exam, 40% could be a bigger number than last year’s 60%.',
      },
      { text: 'More than half passed this year.', bucket: 2, feedback: '40% is less than half.' },
    ],
  },
  {
    kind: 'rule',
    text: 'Try to break it: imagine one case where the given facts are true and the conclusion is false. If you find one, reject the conclusion.',
  },
  { kind: 'practice', skill: 'conclusion-must', count: 3 },
  {
    kind: 'argument',
    prompt: '“The exam was harder” is likely. Does it lean on an idea that nobody stated? Make each one false.',
    reason: 'Last year 60% passed. This year 40% passed.',
    conclusion: 'So the exam was harder.',
    ideas: [
      {
        text: 'More people took the exam this year.',
        opposite: 'The same number or fewer took the exam this year.',
        falls: false,
        feedback: 'The passing rate still fell. The argument does not need this idea.',
      },
      {
        text: 'This year’s examinees were at least as well prepared as last year’s.',
        opposite: 'This year’s examinees were less well prepared than last year’s.',
        falls: true,
        feedback: 'Weaker preparation could explain the drop. The facts don’t rule that out, so the conclusion is not forced.',
      },
    ],
  },
  { kind: 'recap', text: 'Pick what the given facts force, not what usually happens.' },
];
