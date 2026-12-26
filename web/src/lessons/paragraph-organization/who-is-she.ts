import type { Step } from '../../app/lessons/step-kinds';

export const whoIsShe: readonly Step[] = [
  {
    kind: 'order',
    prompt: 'Put these four sentences in order.',
    given: [
      'She gave it to a guard at the gate.',
      'Ana found a blue umbrella in the library.',
      'An hour later, its owner took it from that shelf.',
      'The guard put it on a shelf.',
    ],
    line: ['?', '?', '?', '?'],
    asks: [
      {
        question: 'Which sentence can open?',
        choices: [
          { text: 'Sentence 1', right: false, feedback: 'Who is “she”, and what is “it”? Nothing has told us yet.', line: ['1', '?', '?', '?'] },
          { text: 'Sentence 2', right: true, feedback: 'It names Ana and the umbrella. No word in it points back.', line: ['2', '?', '?', '?'] },
          {
            text: 'Sentence 3',
            right: false,
            feedback: '“That shelf” points back. But no sentence has named a shelf yet.',
            line: ['3', '?', '?', '?'],
          },
          {
            text: 'Sentence 4',
            right: false,
            feedback: '“The guard” and “it” point back to something that we don’t know yet.',
            line: ['4', '?', '?', '?'],
          },
        ],
      },
      {
        question: 'Which one comes next?',
        choices: [
          {
            text: 'Sentence 1',
            right: true,
            feedback: '“She” is Ana, and “it” is the umbrella. Now we also know of a guard.',
            line: ['2', '1', '?', '?'],
          },
          { text: 'Sentence 3', right: false, feedback: 'Which shelf? No sentence has named one yet.', line: ['2', '3', '?', '?'] },
          { text: 'Sentence 4', right: false, feedback: 'Which guard? Another sentence must bring in “a guard” first.', line: ['2', '4', '?', '?'] },
        ],
      },
      {
        question: 'And which one comes then?',
        choices: [
          { text: 'Sentence 3', right: false, feedback: '“That shelf” needs a sentence before it that names a shelf.', line: ['2', '1', '3', '?'] },
          {
            text: 'Sentence 4',
            right: true,
            feedback: '“The guard” is the one at the gate. He uses a shelf, so sentence 3, with “that shelf”, comes last.',
            line: ['2', '1', '4', '3'],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Words like “she”, “it”, “this”, “that” and “the guard” often point back. Put such a sentence after the one that says who or what is meant. The opening sentence needs nothing before it.',
  },
  {
    kind: 'order',
    prompt: 'Now look for ideas that point back.',
    given: [
      'To stop the smell, they added dry leaves.',
      'However, the pile soon began to smell.',
      'Two neighbors started a compost pile.',
      'Thanks to those leaves, the pile no longer smells.',
    ],
    line: ['?', '?', '?', '?'],
    asks: [
      {
        question: 'Which sentence can open?',
        choices: [
          { text: 'Sentence 1', right: false, feedback: 'Which smell, and who are “they”? Nothing has told us yet.', line: ['1', '?', '?', '?'] },
          {
            text: 'Sentence 2',
            right: false,
            feedback: '“However” goes against an earlier idea. So something must come before it.',
            line: ['2', '?', '?', '?'],
          },
          {
            text: 'Sentence 3',
            right: true,
            feedback: 'It brings in the neighbors and their pile. No word in it points back.',
            line: ['3', '?', '?', '?'],
          },
          { text: 'Sentence 4', right: false, feedback: '“Those leaves” points back to leaves that we don’t know yet.', line: ['4', '?', '?', '?'] },
        ],
      },
      {
        question: 'Which one comes next?',
        choices: [
          {
            text: 'Sentence 1',
            right: false,
            feedback: 'Which smell? Another sentence must first say that the pile smells.',
            line: ['3', '1', '?', '?'],
          },
          {
            text: 'Sentence 2',
            right: true,
            feedback: '“The pile” is the one that the neighbors started. “However” brings in a problem.',
            line: ['3', '2', '?', '?'],
          },
          { text: 'Sentence 4', right: false, feedback: 'Which leaves? No sentence has named them yet.', line: ['3', '4', '?', '?'] },
        ],
      },
      {
        question: 'And which one comes then?',
        choices: [
          {
            text: 'Sentence 1',
            right: true,
            feedback: '“The smell” is the problem, and “they” are the neighbors. It names the leaves, so sentence 4, with “those leaves”, comes last.',
            line: ['3', '2', '1', '4'],
          },
          { text: 'Sentence 4', right: false, feedback: '“Those leaves” needs a sentence before it that names leaves.', line: ['3', '2', '4', '?'] },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: '“However” comes after the idea it goes against. “Therefore” comes after its cause. In the exam, find the opening sentence first. Cross out every order that begins with another one. Then test the links in the rest.',
  },
  { kind: 'practice', skill: 'organize-order', count: 3 },
  {
    kind: 'order',
    prompt: 'Careful: a name can mislead you.',
    given: [
      'Carlo agreed and lent it to her.',
      'Mia needed a bike for a race on Sunday.',
      'On Monday, she gave it back with a new bell.',
      'So she asked her cousin Carlo for his.',
    ],
    line: ['?', '?', '?', '?'],
    asks: [
      {
        question: 'Which sentence can open?',
        choices: [
          { text: 'Sentence 1', right: false, feedback: 'It names Carlo. But what did he agree to, and who is “her”?', line: ['1', '?', '?', '?'] },
          {
            text: 'Sentence 2',
            right: true,
            feedback: 'It names Mia and says what she needs. No word in it points back.',
            line: ['2', '?', '?', '?'],
          },
          { text: 'Sentence 3', right: false, feedback: 'It begins with a day. But who is “she”, and what is “it”?', line: ['3', '?', '?', '?'] },
          {
            text: 'Sentence 4',
            right: false,
            feedback: 'It names Carlo. But “so” needs a reason before it, and who is “she”?',
            line: ['4', '?', '?', '?'],
          },
        ],
      },
      {
        question: 'Which one comes next?',
        choices: [
          { text: 'Sentence 1', right: false, feedback: 'Carlo can agree only after someone asks him.', line: ['2', '1', '?', '?'] },
          { text: 'Sentence 3', right: false, feedback: 'She can’t give back a bike before someone lends it to her.', line: ['2', '3', '?', '?'] },
          { text: 'Sentence 4', right: true, feedback: 'She needs a bike, so she asks. “His” means his bike.', line: ['2', '4', '?', '?'] },
        ],
      },
      {
        question: 'And which one comes then?',
        choices: [
          {
            text: 'Sentence 1',
            right: true,
            feedback: 'He agrees to what she asked. She can give the bike back only after that, so sentence 3 comes last.',
            line: ['2', '4', '1', '3'],
          },
          { text: 'Sentence 3', right: false, feedback: 'Not yet. No sentence has said that she got the bike.', line: ['2', '4', '3', '?'] },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Open with the sentence that needs nothing before it. Then ask of each “she”, “it”, “this” or “that”: who or what? The sentence that answers comes first.',
  },
];
