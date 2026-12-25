import type { Step } from '../../app/lessons/step-kinds';

export const sameSizePieces: readonly Step[] = [
  {
    kind: 'bars',
    prompt: 'Someone says that 1/2 + 1/3 = 2/5. Look at the filled parts, then find the true total.',
    bars: [
      { text: '1/2', size: 1, pieces: 2, filled: 1 },
      { text: '1/3', size: 1, pieces: 3, filled: 1 },
      { text: '2/5', size: 1, pieces: 5, filled: 2 },
    ],
    asks: [
      {
        question: 'Can 2/5 be the total?',
        choices: [
          {
            text: 'Yes',
            right: false,
            feedback: 'The filled part of 2/5 is shorter than that of 1/2 alone. A total can’t be smaller than one of its parts.',
          },
          {
            text: 'No',
            right: true,
            feedback: '2/5 is even less than 1/2 alone. The pieces have different sizes, so you can’t just count them.',
          },
        ],
      },
      {
        question: 'Into how many equal pieces do you cut both 1/2 and 1/3?',
        choices: [
          {
            text: '4 pieces',
            right: false,
            feedback: 'That works for 1/2. But the filled part of 1/3 ends inside a piece.',
            bars: [
              { text: '1/2 = 2/4', size: 1, pieces: 4, filled: 2 },
              { text: '1/3', size: 1, pieces: 4, filled: 4 / 3 },
              { text: 'Total: ?', size: 1, pieces: 4, filled: 0 },
            ],
          },
          {
            text: '5 pieces',
            right: false,
            feedback: 'Both filled parts end inside a piece. So you can’t count whole pieces.',
            bars: [
              { text: '1/2', size: 1, pieces: 5, filled: 2.5 },
              { text: '1/3', size: 1, pieces: 5, filled: 5 / 3 },
              { text: 'Total: ?', size: 1, pieces: 5, filled: 0 },
            ],
          },
          {
            text: '6 pieces',
            right: true,
            feedback: '6 is a multiple of 2 and of 3. So both filled parts end at a cut: 3 pieces and 2 pieces.',
            bars: [
              { text: '1/2 = 3/6', size: 1, pieces: 6, filled: 3 },
              { text: '1/3 = 2/6', size: 1, pieces: 6, filled: 2 },
              { text: 'Total: ?', size: 1, pieces: 6, filled: 0 },
            ],
          },
        ],
      },
      {
        question: 'Now count the pieces. What is 1/2 + 1/3?',
        choices: [
          { text: '5/12', right: false, feedback: '5 pieces is right. But each piece is still 1/6 of a bar.' },
          {
            text: '5/6',
            right: true,
            feedback: '3 sixths and 2 sixths are 5 sixths. The size of the pieces stays the same.',
            bars: [
              { text: '1/2 = 3/6', size: 1, pieces: 6, filled: 3 },
              { text: '1/3 = 2/6', size: 1, pieces: 6, filled: 2 },
              { text: 'Total: 5/6', size: 1, pieces: 6, filled: 5 },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'To add, subtract or compare fractions, first cut them into pieces of the same size. Then count the pieces. The bottom number only names the size, so you don’t add it.',
  },
  {
    kind: 'bars',
    prompt: '3/4 of a cake is left. You eat 2/3 of what is left. How much of the whole cake do you eat?',
    bars: [
      { text: 'Left: 3/4', size: 1, pieces: 4, filled: 3 },
      { text: 'You eat: ?', size: 1, pieces: 4, filled: 0 },
    ],
    asks: [
      {
        question: '3 pieces are left. How many pieces are 2/3 of them?',
        choices: [
          {
            text: '1 piece',
            right: false,
            feedback: '1 piece is 1/3 of the 3 pieces. You eat 2/3 of them.',
            bars: [
              { text: 'Left: 3/4', size: 1, pieces: 4, filled: 3 },
              { text: '1 piece', size: 1, pieces: 4, filled: 1 },
            ],
          },
          {
            text: '2 pieces',
            right: true,
            feedback: 'Each piece is 1/3 of the 3 pieces. So 2/3 of them are 2 pieces.',
            bars: [
              { text: 'Left: 3/4', size: 1, pieces: 4, filled: 3 },
              { text: 'You eat: 2/4', size: 1, pieces: 4, filled: 2 },
            ],
          },
          {
            text: '3 pieces',
            right: false,
            feedback: 'That is all that is left. You eat only 2/3 of it.',
            bars: [
              { text: 'Left: 3/4', size: 1, pieces: 4, filled: 3 },
              { text: '3 pieces', size: 1, pieces: 4, filled: 3 },
            ],
          },
        ],
      },
      {
        question: 'So what is 2/3 × 3/4?',
        choices: [
          { text: '5/7', right: false, feedback: 'That adds the tops and the bottoms. The bar shows 2 of 4 pieces.' },
          { text: '2/3', right: false, feedback: '2/3 is your part of what was left. The question asks about the whole cake.' },
          {
            text: '1/2',
            right: true,
            feedback: '2 of 4 pieces are 1/2. Top times top and bottom times bottom gives the same: 6/12 = 1/2.',
            bars: [
              { text: 'Left: 3/4', size: 1, pieces: 4, filled: 3 },
              { text: 'You eat: 2/4 = 1/2', size: 1, pieces: 4, filled: 2 },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: '“Of” means multiply: top times top, bottom times bottom. The pieces need not have the same size. To divide, turn the second fraction upside down and multiply: 2 ÷ 1/3 = 2 × 3 = 6.',
  },
  { kind: 'practice', skill: 'operations-fraction', count: 3 },
  {
    kind: 'bars',
    prompt: 'Careful: don’t judge by the numbers alone. Which is larger, 3/5 or 2/3, and by how much?',
    bars: [
      { text: '3/5', size: 1, pieces: 5, filled: 3 },
      { text: '2/3', size: 1, pieces: 3, filled: 2 },
    ],
    asks: [
      {
        question: 'Into how many equal pieces do you cut both bars?',
        choices: [
          {
            text: '15 pieces',
            right: true,
            feedback: '15 is a multiple of 5 and of 3. So both filled parts end at a cut: 9 pieces and 10 pieces.',
            bars: [
              { text: '3/5 = 9/15', size: 1, pieces: 15, filled: 9 },
              { text: '2/3 = 10/15', size: 1, pieces: 15, filled: 10 },
            ],
          },
          {
            text: '8 pieces',
            right: false,
            feedback: 'Adding 5 and 3 does not help. Both filled parts end inside a piece.',
            bars: [
              { text: '3/5', size: 1, pieces: 8, filled: 4.8 },
              { text: '2/3', size: 1, pieces: 8, filled: 16 / 3 },
            ],
          },
        ],
      },
      {
        question: 'Which fraction is larger, and by how much?',
        choices: [
          {
            text: '3/5, by 1/2',
            right: false,
            feedback: 'That subtracts the tops and the bottoms. Count the pieces of one size: 9 and 10.',
          },
          { text: 'They are equal', right: false, feedback: 'They are close, but the filled parts differ by one piece: 9 and 10.' },
          { text: '2/3, by 1/15', right: true, feedback: '10 pieces are 1 more than 9 pieces, and each piece is 1/15.' },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Add, subtract or compare: same-size pieces first. Multiply: top times top, bottom times bottom. Then check your answer. A total is never smaller than one of its parts.',
  },
];
