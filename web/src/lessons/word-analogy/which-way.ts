import type { Step } from '../../app/lessons/step-kinds';

export const whichWay: readonly Step[] = [
  {
    kind: 'relation',
    prompt: 'Say the link from left to right. Then read each pair in the same direction.',
    pair: 'LEAK : PUDDLE',
    sentences: [
      {
        text: 'A leak and a puddle go together.',
        exact: false,
        feedback: 'Too loose. It does not say which one comes first, so it has no direction.',
      },
      {
        text: 'A leak can cause a puddle.',
        exact: true,
        feedback: 'The cause comes first, then its effect. The right pair must run the same way.',
      },
      {
        text: 'A puddle can cause a leak.',
        exact: false,
        feedback: 'That runs backwards. The leak comes first, and then the puddle.',
      },
    ],
    pairs: [
      {
        text: 'sunburn : sunlight',
        sentence: 'A sunburn can cause sunlight.',
        fits: false,
        feedback: 'The right link, but backwards. Sunlight causes the sunburn.',
      },
      {
        text: 'cup : saucer',
        sentence: 'A cup can cause a saucer.',
        fits: false,
        feedback: 'They go together, but neither one causes the other.',
      },
      {
        text: 'allergy : sneezing',
        sentence: 'An allergy can cause sneezing.',
        fits: true,
        feedback: 'The cause comes first, then its effect, as with the leak and the puddle.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Order matters. If the given pair runs from cause to effect, the answer must too. The same link in reverse order is a trap.',
  },
  { kind: 'practice', skill: 'analogy-cause', count: 2 },
  {
    kind: 'relation',
    prompt: 'This is a new kind of link. Say it from left to right, then test each pair.',
    pair: 'FUNNY : HILARIOUS',
    sentences: [
      {
        text: 'Funny means the same as hilarious.',
        exact: false,
        feedback: 'Not quite. Hilarious means very funny, so one word is stronger.',
      },
      {
        text: 'Funny is a stronger word than hilarious.',
        exact: false,
        feedback: 'That runs backwards. Hilarious means very funny, so it is the stronger word.',
      },
      {
        text: 'Funny is a milder word than hilarious.',
        exact: true,
        feedback: 'The mild word comes first, then the strong one. The right pair must run the same way.',
      },
    ],
    pairs: [
      {
        text: 'dirty : filthy',
        sentence: 'Dirty is a milder word than filthy.',
        fits: true,
        feedback: 'Filthy means very dirty. The mild word comes first, as in the given pair.',
      },
      {
        text: 'tiny : small',
        sentence: 'Tiny is a milder word than small.',
        fits: false,
        feedback: 'The right link, but backwards. Tiny means very small, so the strong word comes first.',
      },
      {
        text: 'shut : closed',
        sentence: 'Shut is a milder word than closed.',
        fits: false,
        feedback: 'These two mean the same. Neither one is stronger.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Some pairs run from mild to strong, others from strong to mild. Say which word is stronger, then keep that order in the answer.',
  },
  { kind: 'practice', skill: 'analogy-degree', count: 2 },
  {
    kind: 'relation',
    prompt: 'Look at the order first. Say the link from left to right, then test each pair.',
    pair: 'STAIN : SPILL',
    sentences: [
      {
        text: 'A stain can be the result of a spill.',
        exact: true,
        feedback: 'This pair starts with the effect. So the right pair must start with its effect too.',
      },
      {
        text: 'A spill can leave a stain.',
        exact: false,
        feedback: 'True, but it starts with the second word. Start with the first, and you can keep the order.',
      },
      {
        text: 'A stain can cause a spill.',
        exact: false,
        feedback: 'That is the wrong way round. The spill comes first, and then the stain.',
      },
    ],
    pairs: [
      {
        text: 'nail : flat tire',
        sentence: 'A nail can be the result of a flat tire.',
        fits: false,
        feedback: 'The right link, but backwards. The nail causes the flat tire.',
      },
      {
        text: 'echo : shout',
        sentence: 'An echo can be the result of a shout.',
        fits: true,
        feedback: 'The effect comes first, then its cause, as with the stain and the spill.',
      },
      {
        text: 'mop : bucket',
        sentence: 'A mop can be the result of a bucket.',
        fits: false,
        feedback: 'They are used together, but neither one causes the other.',
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Say the link from left to right, and keep that direction. The right link in reverse order is still a wrong answer.',
  },
];
