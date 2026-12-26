import type { Step } from '../../app/lessons/step-kinds';

export const pointToProof: readonly Step[] = [
  {
    kind: 'highlight',
    prompt: 'Read this notice. Then test two claims.',
    text: ['The bus should reach the city at noon.', 'In heavy fog, the driver slows down.', 'Passengers can buy snacks on board.'],
    asks: [
      {
        question: '“The bus will certainly arrive at noon.” Which sentence shows it?',
        choices: [
          { at: 0, right: false, feedback: '“Should” says what is expected. It doesn’t say that nothing can change it.' },
          { at: 1, right: false, feedback: 'This gives a reason why the bus could be late.' },
          { at: 2, right: false, feedback: 'This says nothing about the time.' },
          { text: 'No sentence shows it', right: true, feedback: 'The bus is only expected at noon. “Certainly” says more than that.' },
        ],
      },
      {
        question: '“The bus may arrive after noon.” Which sentence shows it best?',
        choices: [
          { at: 0, right: false, feedback: 'This gives the plan. Which sentence says what can slow the bus down?' },
          { at: 1, right: true, feedback: 'A slower bus needs more time. So in fog it may be late.' },
          { at: 2, right: false, feedback: 'Snacks say nothing about the time.' },
          { text: 'No sentence shows it', right: false, feedback: 'Look for something that can slow the bus down.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Accept a claim only if you can point to the words that support it. “Should”, “may” and “is expected to” don’t mean “will”.',
  },
  {
    kind: 'highlight',
    prompt: 'Now watch for small words that change a claim.',
    text: ['On Saturdays, the gym is open only until noon.', 'It opens at six every day.', 'Most members come on Saturdays.'],
    asks: [
      {
        question: '“The gym is closed on Saturday afternoons.” Which sentence shows it?',
        choices: [
          { at: 0, right: true, feedback: '“Only until noon” means that it is closed after that. Other words, but the same fact.' },
          { at: 1, right: false, feedback: 'This says when it opens, not when it closes.' },
          { at: 2, right: false, feedback: 'This says when members come, not when the gym closes.' },
          { text: 'No sentence shows it', right: false, feedback: 'One sentence says until when the gym is open.' },
        ],
      },
      {
        question: '“Every member comes on Saturdays.” Which sentence shows it?',
        choices: [
          { at: 0, right: false, feedback: 'This is about the hours, not about who comes.' },
          { at: 1, right: false, feedback: 'This is about the hours, not about who comes.' },
          { at: 2, right: false, feedback: '“Most” is not “every”. Some members may come only on other days.' },
          { text: 'No sentence shows it', right: true, feedback: 'The text says “most members”. “Every member” goes further.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Watch for claims that say more than the text. “Most” doesn’t mean “every”, and “often” doesn’t mean “always”. A claim may use other words than the text, but it can’t go further.',
  },
  { kind: 'practice', skill: 'reading-inference', count: 3 },
  {
    kind: 'highlight',
    prompt: 'Careful: a claim can sound likely and still have no proof.',
    text: ['Lino read the letter twice.', 'Then he smiled and called his mother.', 'That evening, she cooked his favorite dish.'],
    asks: [
      {
        question: '“The letter made Lino happy.” Which sentence shows it best?',
        choices: [
          { at: 0, right: false, feedback: 'People read bad news twice too.' },
          { at: 1, right: true, feedback: 'He smiled right after he read it. The text doesn’t say “happy”, but these words support it.' },
          { at: 2, right: false, feedback: 'This shows what his mother did, not how he felt about the letter.' },
          { text: 'No sentence shows it', right: false, feedback: 'Look for a sentence that shows how he felt.' },
        ],
      },
      {
        question: '“The letter offered Lino a job.” Which sentence shows it?',
        choices: [
          { at: 0, right: false, feedback: 'He read it with care. But we don’t learn what it says.' },
          { at: 1, right: false, feedback: 'It was good news. But it could also be a prize, or a visit from a friend.' },
          { at: 2, right: false, feedback: 'She cooked something special. But the text doesn’t say why.' },
          { text: 'No sentence shows it', right: true, feedback: 'A job would explain everything. But no words say what was in the letter.' },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'For each choice, point to the words that support it. If you can’t, cross it out, even if it sounds likely. If the choice says more than those words, cross it out too.',
  },
];
