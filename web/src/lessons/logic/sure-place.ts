import type { Step } from '../../app/lessons/step-kinds';

export const surePlace: readonly Step[] = [
  {
    kind: 'order',
    prompt: 'Four people stand in a line. The front is on the left. Who stands where?',
    given: ['Ben is right behind Ana.', 'Cora is not last.', 'Dan is first.'],
    line: ['?', '?', '?', '?'],
    asks: [
      {
        question: 'Which clue gives someone a sure place at once?',
        choices: [
          { text: 'Clue 1', right: false, feedback: 'It keeps Ana and Ben together. But it does not say where they stand.' },
          { text: 'Clue 2', right: false, feedback: 'It only takes one place away from Cora. Three are left.' },
          { text: 'Clue 3', right: true, feedback: 'Dan has only one place, the first. So start here.', line: ['Dan', '?', '?', '?'] },
        ],
      },
      {
        question: 'Ana and Ben stay together. Which places do they have?',
        choices: [
          {
            text: '2nd and 3rd',
            right: false,
            feedback: 'Then only the last place is left for Cora. But clue 2 says that she is not last.',
            line: ['Dan', 'Ana', 'Ben', 'Cora'],
          },
          {
            text: '3rd and 4th',
            right: true,
            feedback: 'Then Cora is 2nd, and every clue fits. No other order does.',
            line: ['Dan', 'Cora', 'Ana', 'Ben'],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Don’t use the clues in the order of the text. First fill the sure place. Then keep together those who belong together. Use clues like “not last” to cross out places.',
  },
  {
    kind: 'order',
    prompt: 'Four buses leave, one after the other.',
    given: ['Blue leaves right after Red.', 'White leaves at some point after Green.', 'Red does not leave first.'],
    line: ['?', '?', '?', '?'],
    asks: [
      {
        question: 'No clue names the first bus. Which one must it be?',
        choices: [
          { text: 'Red', right: false, feedback: 'Clue 3 says that Red does not leave first.', line: ['Red', '?', '?', '?'] },
          {
            text: 'Blue',
            right: false,
            feedback: 'Blue leaves right after Red. So Red would have to come before it.',
            line: ['Blue', '?', '?', '?'],
          },
          {
            text: 'Green',
            right: true,
            feedback: 'Each of the other three has a clue against it. So only Green is left.',
            line: ['Green', '?', '?', '?'],
          },
          {
            text: 'White',
            right: false,
            feedback: 'White leaves after Green. So Green would have to come before it.',
            line: ['White', '?', '?', '?'],
          },
        ],
      },
      {
        question: '“White leaves last.” Must that be true?',
        choices: [
          {
            text: 'Yes',
            right: false,
            feedback: 'This order fits every clue. But is it the only one? Try White as the second bus.',
            line: ['Green', 'Red', 'Blue', 'White'],
          },
          {
            text: 'No',
            right: true,
            feedback: 'With White as the second bus, every clue still fits. White could be last, but it doesn’t have to be.',
            line: ['Green', 'White', 'Red', 'Blue'],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: '“Must be true” means true in every order that fits the clues. If one fitting order breaks the choice, cross it out. “Cannot be true” means true in none. If one fitting order allows the choice, cross it out.',
  },
  {
    kind: 'rule',
    text: 'Floors, days and seats work in the same way. To count a line, count each person once. If one person is third from the front and fourth from the back, that makes 3 + 4 − 1 = 6 people.',
  },
  { kind: 'practice', skill: 'logic-ordering', count: 3 },
  {
    kind: 'order',
    prompt: 'Careful: the clues may leave something open. Put the tallest first.',
    given: ['Lito is taller than Mar and Nena.', 'Mar is taller than Omar.'],
    line: ['?', '?', '?', '?'],
    asks: [
      {
        question: 'Who is the tallest?',
        choices: [
          {
            text: 'Lito',
            right: true,
            feedback: 'He is taller than Mar and Nena. And Omar is even shorter than Mar.',
            line: ['Lito', '?', '?', '?'],
          },
          { text: 'Mar', right: false, feedback: 'Clue 1 says that Lito is taller than Mar.', line: ['Mar', '?', '?', '?'] },
          { text: 'Nobody can tell', right: false, feedback: 'Start with Lito. Is anyone taller than he is?' },
        ],
      },
      {
        question: 'Who is the shortest?',
        choices: [
          {
            text: 'Omar',
            right: false,
            feedback: 'This order fits. But Nena could be even shorter than Omar.',
            line: ['Lito', 'Nena', 'Mar', 'Omar'],
          },
          {
            text: 'Nena',
            right: false,
            feedback: 'This order fits. But Nena could also be taller than Omar.',
            line: ['Lito', 'Mar', 'Omar', 'Nena'],
          },
          {
            text: 'Nobody can tell',
            right: true,
            feedback: 'It is Omar or Nena. No clue compares these two.',
            line: ['Lito', '?', '?', '?'],
          },
        ],
      },
      {
        question: 'Which new fact gives you the whole order?',
        choices: [
          {
            text: 'Nena is shorter than Mar',
            right: false,
            feedback: 'Then Mar is second. But nothing compares Nena with Omar yet.',
            line: ['Lito', 'Mar', '?', '?'],
          },
          {
            text: 'Nena is shorter than Omar',
            right: true,
            feedback: 'Omar is shorter than Mar, so Nena comes last. Now every place is sure.',
            line: ['Lito', 'Mar', 'Omar', 'Nena'],
          },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Start with the sure place, and keep together what belongs together. If more than one order fits, test each choice in all of them. “Must be true” needs every one.',
  },
];
