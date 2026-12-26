import type { Step } from '../../app/lessons/step-kinds';

export const whatIsLeft: readonly Step[] = [
  {
    kind: 'bars',
    prompt: 'A chair costs ₱800. It is 25% off, then 20% off the reduced price. What do you pay?',
    bars: [
      { text: 'Price: ₱800', size: 800, pieces: 4, filled: 4 },
      { text: 'After 25% off: ?', size: 0, pieces: 1, filled: 1 },
      { text: 'After 20% off: ?', size: 0, pieces: 1, filled: 1 },
    ],
    asks: [
      {
        question: '25% is 1 of 4 equal pieces. What is left after the first discount?',
        choices: [
          { text: '₱775', right: false, feedback: 'That takes off ₱25, not 25%. One of the 4 pieces is ₱200.' },
          {
            text: '₱600',
            right: true,
            feedback: 'One piece is ₱200, and ₱800 − ₱200 = ₱600.',
            bars: [
              { text: 'Price: ₱800', size: 800, pieces: 4, filled: 3 },
              { text: 'After 25% off: ₱600', size: 600, pieces: 1, filled: 1 },
              { text: 'After 20% off: ?', size: 0, pieces: 1, filled: 1 },
            ],
          },
          { text: '₱200', right: false, feedback: '₱200 is the discount. The other 3 pieces are left.' },
        ],
      },
      {
        question: 'Which bar do you cut for the second discount?',
        choices: [
          { text: 'The ₱800 bar', right: false, feedback: 'That price is gone. The second discount is taken from the reduced price.' },
          {
            text: 'The ₱600 bar',
            right: true,
            feedback: 'It is 20% off the reduced price. 20% is 1 of 5 equal pieces of ₱600.',
            bars: [
              { text: 'Price: ₱800', size: 800, pieces: 4, filled: 3 },
              { text: 'After 25% off: ₱600', size: 600, pieces: 5, filled: 4 },
              { text: 'After 20% off: ?', size: 0, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
      {
        question: 'So what do you pay?',
        choices: [
          { text: '₱440', right: false, feedback: 'That takes 45% off ₱800. But the second discount is 20% of ₱600: ₱120, not ₱160.' },
          { text: '₱580', right: false, feedback: 'That takes off ₱20, not 20%. One of the 5 pieces is ₱120.' },
          {
            text: '₱480',
            right: true,
            feedback: 'One piece is ₱120, and ₱600 − ₱120 = ₱480.',
            bars: [
              { text: 'Price: ₱800', size: 800, pieces: 4, filled: 3 },
              { text: 'After 25% off: ₱600', size: 600, pieces: 5, filled: 4 },
              { text: 'After 20% off: ₱480', size: 480, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Every percent is a part of some whole. So ask first: percent of what? After a change, the next percent is taken from the new amount. That is why you can’t just add the percents.',
  },
  {
    kind: 'bars',
    prompt: 'Now go backwards. After a discount of 20%, a blanket costs ₱400. What was the original price?',
    bars: [
      { text: 'Original price: ?', size: 500, pieces: 5, filled: 4 },
      { text: 'You pay: ₱400', size: 400, pieces: 1, filled: 1 },
    ],
    asks: [
      {
        question: 'What percent of the original price is ₱400?',
        choices: [
          { text: '20%', right: false, feedback: '20% is the piece that was taken off. You pay the rest.' },
          {
            text: '80%',
            right: true,
            feedback: '20% is gone, so 80% is left: 4 of the 5 pieces.',
            bars: [
              { text: 'Original price: ?', size: 500, pieces: 5, filled: 4 },
              { text: 'You pay: ₱400', size: 400, pieces: 4, filled: 4 },
            ],
          },
          { text: '120%', right: false, feedback: 'That is more than the whole price. A discount makes it less.' },
        ],
      },
      {
        question: 'So what was the original price?',
        choices: [
          {
            text: '₱500',
            right: true,
            feedback: '4 pieces are ₱400, so one piece is ₱100. All 5 pieces are ₱500.',
            bars: [
              { text: 'Original price: ₱500', size: 500, pieces: 5, filled: 5 },
              { text: 'You pay: ₱400', size: 400, pieces: 4, filled: 4 },
            ],
          },
          { text: '₱480', right: false, feedback: 'That adds 20% of ₱400. But the 20% was taken from the original price.' },
          { text: '₱420', right: false, feedback: 'That adds only ₱20. But 4 pieces are ₱400, so one piece is ₱100.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'To go back to the start, ask what percent of it is left. 20% off leaves 80%. Then divide: ₱400 ÷ 0.80 = ₱500. Check it: ₱500 less 20% is ₱400.',
  },
  { kind: 'practice', skill: 'problems-percent', count: 3 },
  {
    kind: 'bars',
    prompt: 'Careful: the percents are equal, but are the amounts? A bus fare of ₱200 rises by 50%. Later it falls by 50%.',
    bars: [
      { text: 'Start: ₱200', size: 200, pieces: 2, filled: 2 },
      { text: 'After the rise: ?', size: 0, pieces: 1, filled: 1 },
      { text: 'After the fall: ?', size: 0, pieces: 1, filled: 1 },
    ],
    asks: [
      {
        question: 'What is the fare after the rise?',
        choices: [
          { text: '₱250', right: false, feedback: 'That adds ₱50, not 50%. Half of ₱200 is ₱100.' },
          {
            text: '₱300',
            right: true,
            feedback: '50% of ₱200 is ₱100, and ₱200 + ₱100 = ₱300.',
            bars: [
              { text: 'Start: ₱200', size: 200, pieces: 2, filled: 2 },
              { text: 'After the rise: ₱300', size: 300, pieces: 3, filled: 3 },
              { text: 'After the fall: ?', size: 0, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
      {
        question: 'And after the fall?',
        choices: [
          { text: '₱200', right: false, feedback: 'That takes off the same ₱100. But now 50% means half of ₱300.' },
          { text: '₱250', right: false, feedback: 'That takes off ₱50, not 50%. Half of ₱300 is ₱150.' },
          {
            text: '₱150',
            right: true,
            feedback: 'Half of ₱300 is ₱150. The fall is larger than the rise, because it starts from more.',
            bars: [
              { text: 'Start: ₱200', size: 200, pieces: 2, filled: 2 },
              { text: 'After the rise: ₱300', size: 300, pieces: 2, filled: 1 },
              { text: 'After the fall: ₱150', size: 150, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Percent of what? Find that whole first. After each change there is a new whole. So equal percents up and down don’t bring you back to the start.',
  },
];
