import type { Step } from '../../app/lessons/step-kinds';

export const realSubject: readonly Step[] = [
  {
    kind: 'highlight',
    prompt: 'This sentence has an error. Find the subject first.',
    text: ['The', 'list', 'of missing', 'documents', 'were sent this', 'morning.'],
    asks: [
      {
        question: 'Which one word is the subject? Tap it.',
        choices: [
          { at: 1, right: true, feedback: 'The list was sent. “Of missing documents” only says what kind of list it is.' },
          { at: 3, right: false, feedback: 'This word belongs to “of missing documents”. That only says what kind of list it is.' },
          { at: 5, right: false, feedback: 'That says when it was sent.' },
        ],
      },
      {
        question: 'Which verb matches the subject?',
        choices: [
          { text: 'was sent', right: true, feedback: 'One list was sent.' },
          { text: 'were sent', right: false, feedback: 'That matches “documents”, the noun just before the verb. But the subject is “list”.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'The verb matches its subject, not the nearest noun. Words like “of the documents” or “along with her friends” only add something. Leave them out, and read the sentence again. But “a number of clerks” takes a plural verb.',
  },
  {
    kind: 'highlight',
    prompt: 'This sentence has an error too.',
    text: ['The', 'cook,', 'as well as two', 'waiters,', 'live near the', 'market.'],
    asks: [
      {
        question: 'Which one word is the subject?',
        choices: [
          { at: 1, right: true, feedback: '“As well as two waiters” stands between commas and only adds something. It is not part of the subject.' },
          { at: 3, right: false, feedback: 'This word belongs to “as well as two waiters”. Leave that out. Who is left?' },
          { at: 5, right: false, feedback: 'That says where, not who.' },
        ],
      },
      {
        question: 'Which verb matches the subject?',
        choices: [
          { text: 'live', right: false, feedback: 'That would be right for “the cook and two waiters”. But “as well as” does not join subjects as “and” does.' },
          { text: 'lives', right: true, feedback: 'The cook lives near the market.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: '“Each” and “every” take a singular verb: “Each of the rooms is clean.” With “or” and “nor”, the verb matches the nearer subject: “Neither the cook nor the waiters are here.”',
  },
  { kind: 'practice', skill: 'error-agreement', count: 3 },
  {
    kind: 'highlight',
    prompt: 'Careful: the subject doesn’t always come first, and not every sentence has an error.',
    text: ['Between the', 'houses', 'and the', 'road', 'stands a tall mango', 'tree.'],
    asks: [
      {
        question: 'Which one word is the subject?',
        choices: [
          { at: 1, right: false, feedback: '“Between the houses and the road” only says where. What stands there?' },
          { at: 3, right: false, feedback: 'That is still part of the place. What stands there?' },
          { at: 5, right: true, feedback: 'A tree stands there. Here the subject comes after its verb.' },
        ],
      },
      {
        question: 'Which verb is right?',
        choices: [
          { text: 'stand', right: false, feedback: 'That would match “houses”, or two things. But only one tree stands there.' },
          { text: 'stands', right: true, feedback: 'One tree stands. So this sentence has no error.' },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Find the verb. Ask who or what does it, and leave out the words in between. Does the verb match that subject? If it does, look for the error in another place, or choose “No error”.',
  },
];
