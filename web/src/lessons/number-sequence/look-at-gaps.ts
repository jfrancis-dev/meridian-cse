import type { Step } from '../../app/lessons/step-kinds';

export const lookAtGaps: readonly Step[] = [
  {
    kind: 'gaps',
    prompt: 'Find the next number. Each bar shows the gap between two numbers.',
    terms: [4, 6, 10, 16, 24],
    gap: 10,
    gaps: [
      { value: 8, feedback: 'That repeats the last gap. But the gaps grow: 2, 4, 6, 8.' },
      { value: 10, feedback: 'Each gap is 2 more than the one before: 2, 4, 6, 8, 10.' },
      { value: 16, feedback: 'That doubles the last gap. But 2, 4, 6, 8 grow by 2 each time.' },
    ],
    next: [
      { value: 10, feedback: '10 is the gap. Add it to the last number.' },
      { value: 32, feedback: 'That adds 8 again. The next gap is 10.' },
      { value: 34, feedback: '24 + 10 = 34.' },
    ],
  },
  {
    kind: 'rule',
    text: 'If the gaps change, find the pattern in the gaps first. Do they grow, shrink or double? Work out the next gap, then add it to the last number.',
  },
  {
    kind: 'gaps',
    prompt: 'Now the numbers fall, so each gap has a minus. What happens to the size of the gaps?',
    terms: [50, 41, 34, 29, 26],
    gap: -1,
    gaps: [
      { value: -3, feedback: 'That repeats the last gap. But the gaps shrink: 9, 7, 5, 3.' },
      { value: -5, feedback: 'That goes back to an earlier gap. The next one is smaller than 3.' },
      { value: -1, feedback: 'Each gap is 2 smaller than the one before: 9, 7, 5, 3, 1.' },
    ],
    next: [
      { value: 25, feedback: '26 − 1 = 25.' },
      { value: 27, feedback: 'That adds 1. The numbers fall, so take 1 away.' },
      { value: 23, feedback: 'That takes away 3 again. The next gap is 1.' },
    ],
  },
  {
    kind: 'rule',
    text: 'Test your pattern on every gap, not only on the last two. Gaps can also double, halve or have gaps of their own. If a number in the middle is missing, check the number after it too.',
  },
  { kind: 'practice', skill: 'sequence-changing', count: 3 },
  {
    kind: 'gaps',
    prompt: 'Careful: these gaps start slowly. Find a pattern that fits all of them.',
    terms: [2, 3, 5, 9, 17],
    gap: 16,
    gaps: [
      { value: 12, feedback: '8 is 4 more than 4. But 4 is only 2 more than 2, so the gaps don’t grow by 4 each time.' },
      { value: 16, feedback: 'Each gap is double the one before: 1, 2, 4, 8, 16.' },
      { value: 9, feedback: 'Growing by 1 fits only the first two gaps, 1 and 2.' },
    ],
    next: [
      { value: 33, feedback: '17 + 16 = 33.' },
      { value: 34, feedback: 'That doubles 17. The gaps double, not the numbers.' },
      { value: 25, feedback: 'That adds 8 again. The next gap is 16.' },
    ],
  },
  {
    kind: 'recap',
    text: 'Write down the gaps. Find a pattern that fits every gap. Work out the next gap, and only then the next number.',
  },
];
