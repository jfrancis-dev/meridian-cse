import type { Step } from '../../app/lessons/step-kinds';

export const ifThen: readonly Step[] = [
  {
    kind: 'switch',
    prompt: 'Flip the switches until you have tried all four cases. Which one does the rule forbid?',
    rule: 'If the siren is on, the gate is closed.',
    parts: [
      { name: 'Siren', named: 'on', other: 'off' },
      { name: 'Gate', named: 'closed', other: 'open' },
    ],
    cases: [
      'The siren is on and the gate is closed, as the rule says.',
      'The siren is on, but the gate is open. The rule forbids only this case.',
      'The siren is off and the gate is closed. It may be closed for another reason.',
      'The siren is off and the gate is open. The rule only speaks about a siren that is on.',
    ],
    sightings: [
      {
        text: 'You hear the siren. It is on.',
        part: 0,
        named: true,
        feedback: 'The rule says so directly. With the siren on, an open gate is forbidden.',
      },
      {
        text: 'You see that the gate is closed.',
        part: 1,
        named: true,
        feedback: 'Two allowed cases have a closed gate: one with the siren on, one with it off.',
      },
      {
        text: 'You see that the gate is open.',
        part: 1,
        named: false,
        feedback: 'An open gate with the siren on is forbidden. So the siren must be off.',
      },
      {
        text: 'It is quiet. The siren is off.',
        part: 0,
        named: false,
        feedback: 'Two allowed cases have the siren off: one with the gate closed, one with it open.',
      },
    ],
  },
  {
    kind: 'rule',
    text: '“If A, then B” proves only two things. A is true, so B is true. B is false, so A is false. If you know only that B is true, or that A is false, you can’t tell.',
  },
  {
    kind: 'switch',
    prompt: 'Here “if” stands in the middle. What follows it is the first part. Try all four cases.',
    rule: 'The lamp is red if the tank is empty.',
    parts: [
      { name: 'Tank', named: 'empty', other: 'not empty' },
      { name: 'Lamp', named: 'red', other: 'not red' },
    ],
    cases: [
      'The tank is empty and the lamp is red, as the rule says.',
      'The tank is empty, but the lamp is not red. The rule forbids only this case.',
      'The lamp is red, but the tank is not empty. Something else may turn it red.',
      'The tank is not empty and the lamp is not red. The rule only speaks about an empty tank.',
    ],
    sightings: [
      {
        text: 'The lamp is red.',
        part: 1,
        named: true,
        feedback: 'An empty tank turns it red, but something else may too. Both cases are allowed.',
      },
      {
        text: 'The lamp is not red.',
        part: 1,
        named: false,
        feedback: 'With an empty tank, the lamp would be red. It is not, so the tank is not empty.',
      },
      {
        text: 'There is water in the tank. It is not empty.',
        part: 0,
        named: false,
        feedback: 'The rule only speaks about an empty tank. Here the lamp may be red or not.',
      },
    ],
  },
  {
    kind: 'rule',
    text: '“Only if” names what is needed. “It is a square only if it has four sides” means: if it is a square, it has four sides. Four sides alone do not make a square.',
  },
  { kind: 'practice', skill: 'logic-conditional', count: 3 },
  {
    kind: 'switch',
    prompt: 'Careful: “only if” tells you what is needed. Try all four cases, then use the rule.',
    rule: 'Ben gets a locker only if he pays a deposit.',
    parts: [
      { name: 'Locker', named: 'yes', other: 'no' },
      { name: 'Deposit', named: 'paid', other: 'not paid' },
    ],
    cases: [
      'Ben has a locker, and he paid. He did what is needed.',
      'Ben has a locker, but he did not pay. The rule forbids only this case.',
      'Ben paid, but has no locker. The rule never promised him one.',
      'Ben did not pay and has no locker. That fits the rule.',
    ],
    sightings: [
      {
        text: 'Ben paid the deposit.',
        part: 1,
        named: true,
        feedback: 'The deposit is needed, but it may not be enough. Maybe no locker is free.',
      },
      {
        text: 'Ben has a locker.',
        part: 0,
        named: true,
        feedback: 'He could not get it without the deposit. So he paid.',
      },
      {
        text: 'Ben did not pay the deposit.',
        part: 1,
        named: false,
        feedback: 'The deposit is needed. Without it, he gets no locker.',
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Find the one case that the rule forbids. If what you see leaves only one case, you know the answer. If it leaves two, you can’t tell.',
  },
];
