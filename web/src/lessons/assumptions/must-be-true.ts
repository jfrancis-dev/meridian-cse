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
    prompt: 'Last month, 60% of the stalls in a market were rented. This month, 40% are. Sort each conclusion.',
    buckets,
    items: [
      { text: 'The share of rented stalls fell.', bucket: 0, feedback: '40% is lower than 60%, so this is forced.' },
      { text: 'The rent went up.', bucket: 1, feedback: 'This could explain the drop, but no reason is given.' },
      {
        text: 'Fewer stalls are rented.',
        bucket: 1,
        feedback: 'If the market added many new stalls, 40% could be a bigger number than last month’s 60%.',
      },
      { text: 'More than half are rented this month.', bucket: 2, feedback: '40% is less than half.' },
    ],
  },
  {
    kind: 'rule',
    text: 'Try to break it: imagine one case where the given facts are true and the conclusion is false. If you find one, reject the conclusion.',
  },
  { kind: 'practice', skill: 'conclusion-must', count: 3 },
  {
    kind: 'argument',
    prompt: '“The rent went up” may sound likely. Does it lean on an idea that nobody stated? Make each one false.',
    reason: 'Last month, 60% of the stalls were rented. This month, 40% are.',
    conclusion: 'So the rent went up.',
    ideas: [
      {
        text: 'The market has more stalls this month.',
        opposite: 'The market has the same number of stalls or fewer this month.',
        falls: false,
        feedback: 'The share of rented stalls still fell. The argument does not need this idea.',
      },
      {
        text: 'Nothing else, such as a new market nearby, explains the drop.',
        opposite: 'Something else, such as a new market nearby, explains the drop.',
        falls: true,
        feedback: 'Then the rent may be the same as before. So the conclusion is not forced.',
      },
    ],
  },
  { kind: 'recap', text: 'Pick what the given facts force, not what usually happens.' },
];
