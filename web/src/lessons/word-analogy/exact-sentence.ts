import type { Step } from '../../app/lessons/step-kinds';

export const exactSentence: readonly Step[] = [
  {
    kind: 'relation',
    prompt: 'Say the link between the two words in a sentence. Then test other pairs in the same sentence.',
    pair: 'BAKER : FLOUR',
    sentences: [
      {
        text: 'A baker uses flour.',
        exact: false,
        feedback: 'Too loose. A potter uses clay, but a barber uses scissors too. Both would pass, and only one is right.',
      },
      {
        text: 'A baker makes things out of flour.',
        exact: true,
        feedback: 'Flour is the material. This sentence says exactly what a baker does with it.',
      },
      {
        text: 'A baker sells flour.',
        exact: false,
        feedback: 'A baker sells bread. Flour is what the bread is made from.',
      },
    ],
    pairs: [
      {
        text: 'barber : scissors',
        sentence: 'A barber makes things out of scissors.',
        fits: false,
        feedback: 'Scissors are a barber’s tool. Nothing is made out of them.',
      },
      {
        text: 'potter : clay',
        sentence: 'A potter makes things out of clay.',
        fits: true,
        feedback: 'Clay is the potter’s material, as flour is the baker’s.',
      },
      {
        text: 'cook : kitchen',
        sentence: 'A cook makes things out of a kitchen.',
        fits: false,
        feedback: 'A kitchen is the place where a cook works. It is not a material.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Link the two words in one exact sentence, then put each option in it. “Uses” is often too loose: a tool, a material and a place would all pass.',
  },
  {
    kind: 'relation',
    prompt: 'Try a new pair. Find the exact sentence, then test each pair in it.',
    pair: 'TAILOR : NEEDLE',
    sentences: [
      {
        text: 'A tailor makes a needle.',
        exact: false,
        feedback: 'A tailor makes clothes. The needle only helps to sew them.',
      },
      {
        text: 'A tailor needs a needle.',
        exact: false,
        feedback: 'Too loose. A candle maker needs wax too, but wax is a material, not a tool.',
      },
      {
        text: 'A tailor uses a needle as a tool.',
        exact: true,
        feedback: '“As a tool” makes it exact. A material or a finished work no longer passes.',
      },
    ],
    pairs: [
      {
        text: 'candle maker : wax',
        sentence: 'A candle maker uses wax as a tool.',
        fits: false,
        feedback: 'Candles are made of wax. It is a material, not a tool.',
      },
      {
        text: 'cartoonist : comic strip',
        sentence: 'A cartoonist uses a comic strip as a tool.',
        fits: false,
        feedback: 'A comic strip is what a cartoonist draws. It is the finished work, not a tool.',
      },
      {
        text: 'gardener : rake',
        sentence: 'A gardener uses a rake as a tool.',
        fits: true,
        feedback: 'A rake is a gardener’s tool, as a needle is a tailor’s.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'If two options fit, your sentence is too loose. Say more exactly what the first does with the second: makes it, repairs it, or uses it as a tool.',
  },
  { kind: 'practice', skill: 'analogy-worker', count: 3 },
  {
    kind: 'relation',
    prompt: 'Careful: one sentence here is true, but too loose. Find the exact one, then test each pair.',
    pair: 'SCULPTOR : STATUE',
    sentences: [
      {
        text: 'A sculptor creates a statue.',
        exact: true,
        feedback: 'The statue is the finished work, and the sculptor is the one who makes it.',
      },
      {
        text: 'A sculptor works on a statue.',
        exact: false,
        feedback: 'True, but too loose. A mechanic works on an engine too, and does not create it.',
      },
      {
        text: 'A statue creates a sculptor.',
        exact: false,
        feedback: 'That runs backwards. The sculptor makes the statue.',
      },
    ],
    pairs: [
      {
        text: 'poet : poem',
        sentence: 'A poet creates a poem.',
        fits: true,
        feedback: 'A poem is the poet’s finished work, as a statue is the sculptor’s.',
      },
      {
        text: 'mechanic : engine',
        sentence: 'A mechanic creates an engine.',
        fits: false,
        feedback: 'A mechanic repairs an engine that somebody else made.',
      },
      {
        text: 'museum : painting',
        sentence: 'A museum creates a painting.',
        fits: false,
        feedback: 'A museum shows paintings. Painters create them.',
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Make one exact sentence, and test every option in it. If two options fit, make the sentence more exact.',
  },
];
