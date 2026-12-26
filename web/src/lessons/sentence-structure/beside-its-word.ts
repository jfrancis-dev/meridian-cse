import type { Step } from '../../app/lessons/step-kinds';

export const besideItsWord: readonly Step[] = [
  {
    kind: 'order',
    prompt: 'The table has three legs, not the man. Does Nina’s sentence say that?',
    line: ['Nina sold', 'a table', 'to a man', 'with three legs'],
    asks: [
      {
        question: 'What does “with three legs” seem to describe now?',
        choices: [
          { text: 'The table', right: false, feedback: 'Nina means the table. But “a man” stands right before the phrase.' },
          { text: 'The man', right: true, feedback: 'The phrase stands right beside “a man”. So he seems to have three legs.' },
        ],
      },
      {
        question: 'Where should “with three legs” go?',
        choices: [
          {
            text: 'At the start',
            right: false,
            feedback: 'Now Nina seems to have three legs.',
            line: ['With three legs,', 'Nina sold', 'a table', 'to a man'],
          },
          {
            text: 'After “a table”',
            right: true,
            feedback: 'Now the phrase stands right beside the table, so only the table has three legs.',
            line: ['Nina sold', 'a table', 'with three legs', 'to a man'],
          },
          {
            text: 'At the end',
            right: false,
            feedback: 'That is where it was. The man seems to have three legs.',
            line: ['Nina sold', 'a table', 'to a man', 'with three legs'],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Put a describing phrase right beside the word it describes. At the end of a sentence, it can seem to describe the wrong word.',
  },
  {
    kind: 'order',
    prompt: 'Rosa cooked dinner. Then the phone rang, and she answered it. Finish each sentence.',
    line: ['After cooking dinner,', '?', '?'],
    asks: [
      {
        question: 'Who or what can come right after “After cooking dinner,”?',
        choices: [
          {
            text: 'The phone',
            right: false,
            feedback: 'Now the phone seems to have cooked dinner.',
            line: ['After cooking dinner,', 'the phone', '?'],
          },
          {
            text: 'Rosa’s phone',
            right: false,
            feedback: 'That is still a phone, not Rosa. A phone can’t cook.',
            line: ['After cooking dinner,', 'Rosa’s phone', '?'],
          },
          {
            text: 'Rosa',
            right: true,
            feedback: 'She did the cooking. So her name comes right after the comma.',
            line: ['After cooking dinner,', 'Rosa', 'answered the phone'],
          },
        ],
      },
      {
        question: 'Now the sentence begins with “Ringing loudly,”. Who or what comes next?',
        choices: [
          {
            text: 'The phone',
            right: true,
            feedback: 'The phone was ringing. So it comes right after the comma.',
            line: ['Ringing loudly,', 'the phone', 'surprised Rosa'],
          },
          { text: 'Rosa', right: false, feedback: 'Now Rosa seems to be ringing.', line: ['Ringing loudly,', 'Rosa', '?'] },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'An opening phrase like “After cooking dinner,” describes what comes right after the comma. So name the doer there. Also put “only” and “even” right before the word they point to. That is the clearest place.',
  },
  { kind: 'practice', skill: 'structure-modifier', count: 3 },
  {
    kind: 'order',
    prompt: 'Careful: one small word can change the meaning. Put “only” into this sentence.',
    line: ['Ana', 'bought', 'rice'],
    asks: [
      {
        question: 'Ana bought rice and nothing else. Where is “only” clearest?',
        choices: [
          {
            text: 'Before “Ana”',
            right: false,
            feedback: 'That means that nobody else bought rice. It doesn’t say what else Ana bought.',
            line: ['Only Ana', 'bought', 'rice'],
          },
          { text: 'Before “rice”', right: true, feedback: '“Only” points to “rice”: rice, and nothing else.', line: ['Ana', 'bought', 'only rice'] },
        ],
      },
      {
        question: 'Now say that nobody else bought rice. Where does “only” go?',
        choices: [
          { text: 'Before “Ana”', right: true, feedback: '“Only” points to “Ana”: Ana, and nobody else.', line: ['Only Ana', 'bought', 'rice'] },
          {
            text: 'Before “rice”',
            right: false,
            feedback: 'That means that she bought nothing else. Other people may have bought rice too.',
            line: ['Ana', 'bought', 'only rice'],
          },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Ask who or what the phrase describes, and put it right beside that word. After an opening phrase, name the doer first. Then read the sentence again: can it still mean something else?',
  },
];
