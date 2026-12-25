import type { Step } from '../../app/lessons/step-kinds';

const buckets = ['Must be true', 'Could be true', 'Contradicted'];

export const mustBeTrue: readonly Step[] = [
  {
    kind: 'sorter',
    prompt: 'Every seat on the bus is taken, and three passengers are standing. Sort each statement.',
    buckets,
    items: [
      {
        text: 'There are more passengers than seats.',
        bucket: 0,
        feedback: 'Full seats plus people standing means more passengers than seats.',
      },
      { text: 'It is rush hour.', bucket: 1, feedback: 'Likely, but a bus can be full at any time.' },
      {
        text: 'There is an empty seat at the back.',
        bucket: 2,
        feedback: 'Every seat is taken, so this cannot be true.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'A conclusion must be true only when it cannot be false while the statement is true. Likely is not enough.',
  },
  {
    kind: 'sorter',
    prompt: 'Last year 60% passed. This year 40% passed. Sort each statement.',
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
    text: 'Try to break it: imagine one case where the statement is true and the option is false. If you find one, reject the option.',
  },
  { kind: 'practice', skill: 'conclusion-must', count: 3 },
  { kind: 'recap', text: 'Pick what the statement forces, not what usually happens.' },
];
