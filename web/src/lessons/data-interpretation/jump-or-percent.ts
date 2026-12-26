import type { Step } from '../../app/lessons/step-kinds';

export const jumpOrPercent: readonly Step[] = [
  {
    kind: 'bars',
    prompt: 'A chess club grew from 20 to 40 members, and a choir from 100 to 130. Which one grew by the larger percent?',
    bars: [
      { text: 'Chess at the start: 20', size: 20, pieces: 1, filled: 1 },
      { text: 'Chess, growth: 20', size: 20, pieces: 1, filled: 1 },
      { text: 'Choir at the start: 100', size: 100, pieces: 1, filled: 1 },
      { text: 'Choir, growth: 30', size: 30, pieces: 1, filled: 1 },
    ],
    asks: [
      {
        question: 'By what percent did the chess club grow?',
        choices: [
          { text: '20%', right: false, feedback: '20 is the number of new members. Compare it with the 20 at the start.' },
          {
            text: '100%',
            right: true,
            feedback: 'The growth is as long as the start: 20 of 20 is 100%.',
            bars: [
              { text: 'Chess at the start: 20', size: 20, pieces: 1, filled: 1 },
              { text: 'Chess, growth: 20 = 100%', size: 20, pieces: 1, filled: 1 },
              { text: 'Choir at the start: 100', size: 100, pieces: 1, filled: 1 },
              { text: 'Choir, growth: 30', size: 30, pieces: 1, filled: 1 },
            ],
          },
          { text: '200%', right: false, feedback: '40 is 200% of 20, but that counts the first 20 too. Only the growth counts.' },
        ],
      },
      {
        question: 'By what percent did the choir grow?',
        choices: [
          { text: '130%', right: false, feedback: '130 is 130% of 100, but that counts the first 100 too. Only the growth counts.' },
          { text: '23%', right: false, feedback: 'That is 30 ÷ 130, rounded. Divide by the 100 at the start.' },
          {
            text: '30%',
            right: true,
            feedback: 'The start is 10 pieces of 10, and the growth is 3 of them: 30%.',
            bars: [
              { text: 'Chess at the start: 20', size: 20, pieces: 1, filled: 1 },
              { text: 'Chess, growth: 20 = 100%', size: 20, pieces: 1, filled: 1 },
              { text: 'Choir at the start: 100', size: 100, pieces: 10, filled: 10 },
              { text: 'Choir, growth: 30 = 30%', size: 30, pieces: 3, filled: 3 },
            ],
          },
        ],
      },
      {
        question: 'So which one grew by the larger percent?',
        choices: [
          { text: 'The choir', right: false, feedback: 'It gained more members, 30 against 20. But 30 is only 30% of its start.' },
          { text: 'The chess club', right: true, feedback: 'It gained fewer members, but 100% of its start. That is more than 30%.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Percent change = change ÷ starting amount. First find the change. Then divide it by the amount at the start, never by the new amount.',
  },
  {
    kind: 'bars',
    prompt: 'A canteen sold 50 lunches on Monday and 40 on Tuesday. By what percent did its sales fall?',
    bars: [
      { text: 'Monday: 50', size: 50, pieces: 1, filled: 1 },
      { text: 'Tuesday: 40', size: 40, pieces: 1, filled: 1 },
      { text: 'Change: 10', size: 10, pieces: 1, filled: 1 },
    ],
    asks: [
      {
        question: 'With which bar do you compare the change?',
        choices: [
          {
            text: 'Monday, 50',
            right: true,
            feedback: 'The fall starts from 50, so 50 is the whole. It is 5 pieces of 10.',
            bars: [
              { text: 'Monday: 50', size: 50, pieces: 5, filled: 5 },
              { text: 'Tuesday: 40', size: 40, pieces: 1, filled: 1 },
              { text: 'Change: 10', size: 10, pieces: 1, filled: 1 },
            ],
          },
          {
            text: 'Tuesday, 40',
            right: false,
            feedback: '40 is the new amount. Compare a change with the amount at the start.',
            bars: [
              { text: 'Monday: 50', size: 50, pieces: 1, filled: 1 },
              { text: 'Tuesday: 40', size: 40, pieces: 4, filled: 4 },
              { text: 'Change: 10', size: 10, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
      {
        question: 'By what percent did the sales fall?',
        choices: [
          { text: '10%', right: false, feedback: '10 is the number of lunches. Compare it with 50.' },
          { text: '25%', right: false, feedback: 'That is 10 ÷ 40. The start was 50.' },
          { text: '20%', right: true, feedback: '10 ÷ 50 = 0.20. The change is 1 of 5 equal pieces, so 20%.' },
        ],
      },
      {
        question: 'On Wednesday it sells 50 again. By what percent do the sales rise?',
        choices: [
          { text: '20%', right: false, feedback: 'The change is 10 again, but now the start is 40.' },
          {
            text: '25%',
            right: true,
            feedback: '10 ÷ 40 = 0.25. The same 10 is a larger part of a smaller start.',
            bars: [
              { text: 'Tuesday: 40', size: 40, pieces: 4, filled: 4 },
              { text: 'Wednesday: 50', size: 50, pieces: 1, filled: 1 },
              { text: 'Change: 10', size: 10, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'In “what percent more than last year”, last year’s amount is the whole. And if the amounts are percents, a fall from 40% to 30% is 10 points, but 10 ÷ 40 = 25% of the start.',
  },
  { kind: 'practice', skill: 'data-percent', count: 3 },
  {
    kind: 'bars',
    prompt: 'Careful: find the whole first. Rosa earns ₱600 a day, and Ben earns ₱400. What percent more than Ben does Rosa earn?',
    bars: [
      { text: 'Rosa: ₱600', size: 600, pieces: 1, filled: 1 },
      { text: 'Ben: ₱400', size: 400, pieces: 1, filled: 1 },
      { text: 'Difference: ₱200', size: 200, pieces: 1, filled: 1 },
    ],
    asks: [
      {
        question: '“More than Ben”: which amount is the whole?',
        choices: [
          { text: '₱600', right: false, feedback: 'That is Rosa’s pay. “Than Ben” says that Ben’s pay is the whole.' },
          {
            text: '₱400',
            right: true,
            feedback: '“Than Ben” makes Ben’s ₱400 the whole. It is 2 pieces of ₱200.',
            bars: [
              { text: 'Rosa: ₱600', size: 600, pieces: 1, filled: 1 },
              { text: 'Ben: ₱400', size: 400, pieces: 2, filled: 2 },
              { text: 'Difference: ₱200', size: 200, pieces: 1, filled: 1 },
            ],
          },
        ],
      },
      {
        question: 'What percent more does Rosa earn?',
        choices: [
          { text: '50%', right: true, feedback: '200 ÷ 400 = 0.50. The difference is 1 of 2 equal pieces.' },
          { text: '33%', right: false, feedback: 'That is 200 ÷ 600, rounded. It compares with Rosa’s own pay.' },
          {
            text: '150%',
            right: false,
            feedback: '₱600 is 150% of ₱400, but that counts all of Ben’s pay too. “More” counts only the difference.',
          },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'First find the change, then divide by the start. A small jump from a small start can be a larger percent than a big jump from a big start.',
  },
];
