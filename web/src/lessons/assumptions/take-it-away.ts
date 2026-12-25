import type { Step } from '../../app/lessons/step-kinds';

export const takeItAway: readonly Step[] = [
  {
    kind: 'argument',
    prompt: 'Take each hidden idea away: make it false. Then see if the conclusion stands or falls.',
    reason: 'The clinic now opens at 6 a.m.',
    conclusion: 'So workers can visit it before their shifts.',
    ideas: [
      {
        text: 'Many workers asked for earlier hours.',
        opposite: 'Not many workers asked for earlier hours.',
        falls: false,
        feedback: 'Workers can still come at 6 a.m., even if nobody asked for it. This idea only helps the argument.',
      },
      {
        text: 'Some shifts start after 6 a.m.',
        opposite: 'No shift starts after 6 a.m.',
        falls: true,
        feedback:
          'Then every shift has started by the time the clinic opens. No worker can go there first, so the argument needs this idea.',
      },
      {
        text: 'Every shift starts at 8 a.m.',
        opposite: 'Not every shift starts at 8 a.m.',
        falls: false,
        feedback: 'Shifts may start at 7 or 9, and workers can still go first. This idea says more than the argument needs.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'An assumption is an idea that the argument needs but does not say. To test an idea, make it false. If the reason no longer supports the conclusion, the argument assumes that idea.',
  },
  {
    kind: 'argument',
    prompt: 'Try a new one. Make each idea false, and see if the conclusion stands or falls.',
    reason: 'The bridge will close for repairs on Monday.',
    conclusion: 'So Tess will need another way to get to work on Monday.',
    ideas: [
      {
        text: 'Everyone in her town uses this bridge.',
        opposite: 'Some people in her town do not use this bridge.',
        falls: false,
        feedback: 'Tess may still need it, whatever the others do. This idea says more than the argument needs.',
      },
      {
        text: 'The repairs will take more than a week.',
        opposite: 'The repairs will take a week or less.',
        falls: false,
        feedback: 'The bridge is still closed on Monday. That day is all the argument is about.',
      },
      {
        text: 'Tess crosses this bridge on her way to work.',
        opposite: 'Tess does not cross this bridge on her way to work.',
        falls: true,
        feedback: 'Then the closed bridge does not change her way to work, so the argument needs this idea.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Watch for two traps. One idea only helps the argument. Another says more than the argument needs. Make each one false: the conclusion still stands, so it is not the assumption.',
  },
  { kind: 'practice', skill: 'assumption-find', count: 3 },
  {
    kind: 'argument',
    prompt: 'These two ideas look alike, but the argument needs only one. Which one?',
    reason: 'The last bus to San Roque leaves at 9 p.m. Mila’s class ends at 8 p.m.',
    conclusion: 'So she can take that bus home after class.',
    ideas: [
      {
        text: 'She can reach the bus stop within an hour.',
        opposite: 'She needs more than an hour to reach the bus stop.',
        falls: true,
        feedback: 'Then the bus leaves before she gets there, so the argument needs this idea.',
      },
      {
        text: 'The bus stop is beside her school.',
        opposite: 'The bus stop is not beside her school.',
        falls: false,
        feedback: 'She has an hour, so it may be farther away. This idea says more than the argument needs.',
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Make the idea false. If the reason no longer supports the conclusion, you have found the assumption.',
  },
];
