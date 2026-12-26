import type { Step } from '../../app/lessons/step-kinds';

export const whatElse: readonly Step[] = [
  {
    kind: 'argument',
    prompt: 'It came after. But did it come because of it? Make each idea false.',
    reason: 'A gym put up big mirrors in January. That month, more people came than in December.',
    conclusion: 'So the mirrors brought them in.',
    ideas: [
      {
        text: 'Every member likes the mirrors.',
        opposite: 'Some members do not like the mirrors.',
        falls: false,
        feedback: 'The mirrors could still bring in the others. This idea says more than the argument needs.',
      },
      {
        text: 'Nothing else, such as New Year plans, explains the rise.',
        opposite: 'Something else, such as New Year plans, explains the rise.',
        falls: true,
        feedback: 'Then the mirrors may have brought in nobody. So the argument needs this idea.',
      },
      {
        text: 'The mirrors were cheap.',
        opposite: 'The mirrors were not cheap.',
        falls: false,
        feedback: 'The price says nothing about why more people came.',
      },
    ],
  },
  {
    kind: 'rule',
    text: '“After it” does not mean “because of it”. Perhaps something else changed, it would have happened anyway, or the “effect” came first. The argument must assume that no such explanation accounts for all of the result.',
  },
  {
    kind: 'argument',
    prompt: 'Here two things go together. Which one leads to the other?',
    reason: 'In one office, the people who drink the most coffee sleep the least.',
    conclusion: 'So the coffee keeps them awake.',
    ideas: [
      {
        text: 'Everyone in the office drinks coffee.',
        opposite: 'Some people in the office drink no coffee.',
        falls: false,
        feedback: 'The argument is about those who drink the most. It does not need the others.',
      },
      {
        text: 'Their short sleep is not the reason for all that coffee.',
        opposite: 'Their short sleep is the reason for all that coffee.',
        falls: true,
        feedback: 'Then the short sleep comes first and the coffee follows. The cause runs the other way.',
      },
    ],
  },
  { kind: 'practice', skill: 'assumption-causal', count: 2 },
  {
    kind: 'sorter',
    prompt: '“A school got a louder bell, and now fewer pupils come late. So the bell helps them come on time.” What does each fact do to this conclusion?',
    item: 'Fact',
    buckets: ['Weakens it', 'Strengthens it', 'Does neither'],
    items: [
      {
        text: 'Roadwork near the school ended in the same week.',
        bucket: 0,
        feedback: 'This gives another explanation: the way to school may be faster now.',
      },
      {
        text: 'At a similar school nearby, with no new bell, as many pupils come late as before.',
        bucket: 1,
        feedback: 'A cause in the whole area would have helped that school too. So the bell is a likelier cause.',
      },
      { text: 'The parents paid for the bell.', bucket: 2, feedback: 'Who paid does not tell us why fewer pupils come late.' },
    ],
  },
  {
    kind: 'rule',
    text: 'A fact weakens the claim if it gives another explanation. It strengthens the claim if it rules one out. A strong way is to compare with a similar group where nothing was changed.',
  },
  { kind: 'practice', skill: 'argument-evidence', count: 2 },
  {
    kind: 'argument',
    prompt: 'Careful: these two ideas look alike, but the argument needs only one.',
    reason: 'Ben takes a new route, and school holidays have begun. His trip is now ten minutes shorter.',
    conclusion: 'So the new route saves him time.',
    ideas: [
      {
        text: 'The holidays explain none of the ten minutes.',
        opposite: 'The holidays explain some of the ten minutes.',
        falls: false,
        feedback: 'The route can still save him the other minutes. “None” says more than the argument needs.',
      },
      {
        text: 'The holidays do not explain all of the ten minutes.',
        opposite: 'The holidays explain all of the ten minutes.',
        falls: true,
        feedback: 'Then nothing is left for the route to explain. So the argument needs this idea.',
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Before you accept a cause, ask what else could explain the result. A fact that offers another explanation weakens the claim. A fact that rules one out strengthens it.',
  },
];
