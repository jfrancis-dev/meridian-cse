import type { Step } from '../../app/lessons/step-kinds';

export const linkFirst: readonly Step[] = [
  {
    kind: 'sorter',
    item: 'Sentence',
    prompt: '“Ben waters his plants every day.” Is each next sentence a result of that, a contrast to it, or one more point?',
    buckets: ['Result', 'Contrast', 'One more point'],
    items: [
      { text: 'They are growing well.', bucket: 0, feedback: 'Water makes plants grow. So this follows from the first idea.' },
      { text: 'Their leaves are dry.', bucket: 1, feedback: 'After so much water, you expect fresh leaves. This goes against the first idea.' },
      {
        text: 'He gives them plant food every month.',
        bucket: 2,
        feedback: 'This is another thing that he does for his plants. The watering does not cause it, and it does not go against the watering.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'First name the link between the two ideas. Then choose the word: “therefore” for a result, “however” for a contrast, “moreover” for one more point.',
  },
  {
    kind: 'sorter',
    item: 'Pair',
    prompt: 'Now name the link yourself. Which word should begin the second sentence?',
    buckets: ['Therefore', 'However', 'Moreover'],
    items: [
      {
        text: 'The hall has only 50 chairs. All 80 guests found a seat.',
        bucket: 1,
        feedback: 'With 50 chairs, you don’t expect 80 people to sit. The second idea goes against the first.',
      },
      {
        text: 'The elevator is broken. We must take the stairs.',
        bucket: 0,
        feedback: 'The broken elevator is the cause, and taking the stairs is the result.',
      },
      {
        text: 'The room is clean. It has a view of the sea.',
        bucket: 2,
        feedback: 'These are two good points about the same room. Neither one causes the other.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Other links have their own words. An example: “for example”. Another choice: “alternatively”. A condition: “provided that”. An exception: “unless”. An end point: “until”. So name the link first, every time.',
  },
  { kind: 'practice', skill: 'completion-transition', count: 3 },
  {
    kind: 'sorter',
    item: 'Pair',
    prompt: 'Careful: what comes later is not always a result. Which words should begin the second sentence?',
    buckets: ['As a result', 'However', 'For example'],
    items: [
      {
        text: 'The team trained hard for months. It lost its first game.',
        bucket: 1,
        feedback: 'The loss came later, but the training did not cause it. After hard training, you expect a win.',
      },
      {
        text: 'The town holds many events. A boat race takes place in May.',
        bucket: 2,
        feedback: 'The boat race is one of the many events. It is a case of the first idea, not a result of it.',
      },
      {
        text: 'Heavy rain fell all night. The river rose by a meter.',
        bucket: 0,
        feedback: 'This also came later, but here the rain is the cause. A river rises after heavy rain.',
      },
    ],
  },
  { kind: 'recap', text: 'Cover the choices. Say how the second idea is linked to the first. Only then look for the word with that meaning.' },
];
