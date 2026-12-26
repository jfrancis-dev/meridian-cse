import type { Step } from '../../app/lessons/step-kinds';

export const praiseOrInsult: readonly Step[] = [
  {
    kind: 'sorter',
    prompt: 'These three words can describe the same room, one with little space. What does each word do?',
    item: 'Word',
    buckets: ['It praises', 'It stays neutral', 'It criticizes'],
    items: [
      { text: 'cozy', bucket: 0, feedback: 'Cozy means small in a pleasant way, warm and comfortable.' },
      { text: 'small', bucket: 1, feedback: 'Small only gives the size. It does not judge the room.' },
      { text: 'cramped', bucket: 2, feedback: 'Cramped means that there is not enough space. It is a complaint.' },
    ],
  },
  {
    kind: 'rule',
    text: 'Words can share a meaning but not a feeling. Ask two questions. What does the word say? And does it praise, criticize or only state a fact? The right choice must pass both.',
  },
  {
    kind: 'highlight',
    prompt: 'Which word fits the blank? Find the feeling first.',
    text: ['The mayor gave Dan', 'an award', 'for his ____ rescue', 'during the flood.'],
    asks: [
      {
        question: 'Which words show if the rescue is praised or criticized?',
        choices: [
          { at: 0, right: false, feedback: 'That says who gave something to whom. What did the mayor give?' },
          { at: 1, right: true, feedback: 'An award is praise. So the missing word must praise the rescue too.' },
          { at: 3, right: false, feedback: 'That says when it happened. It does not judge the rescue.' },
        ],
      },
      {
        question: 'Which word fits the blank?',
        choices: [
          { text: 'Reckless', right: false, feedback: 'It means that Dan took a risk without caring about the danger. That is criticism.' },
          { text: 'Dangerous', right: false, feedback: 'That may be true. But it only says how risky the rescue was. It is no praise.' },
          { text: 'Courageous', right: true, feedback: 'It says that Dan faced the danger, and it praises him for that.' },
        ],
      },
    ],
  },
  {
    kind: 'order',
    prompt: 'Words also have a strength. Put “demand”, “suggest” and “urge” in order, from the mildest to the strongest.',
    line: ['?', '?', '?'],
    asks: [
      {
        question: 'Which one is the mildest?',
        choices: [
          {
            text: 'Demand',
            right: false,
            feedback: 'To demand is to ask with force, as if nobody may refuse.',
            line: ['demand', '?', '?'],
          },
          { text: 'Suggest', right: true, feedback: 'To suggest is only to offer an idea.', line: ['suggest', '?', '?'] },
          {
            text: 'Urge',
            right: false,
            feedback: 'To urge is to try hard to persuade someone. One of the others is milder.',
            line: ['urge', '?', '?'],
          },
        ],
      },
      {
        question: 'Which one comes next?',
        choices: [
          {
            text: 'Demand',
            right: false,
            feedback: 'To demand is to expect a yes. One word stands between this and “suggest”.',
            line: ['suggest', 'demand', '?'],
          },
          {
            text: 'Urge',
            right: true,
            feedback: 'It is stronger than “suggest”, but it still tries to persuade. So “demand” comes last.',
            line: ['suggest', 'urge', 'demand'],
          },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'If the exam asks for the strongest or the mildest word, put all four on a line from mild to strong. Then take the end that it asks for. A negative word can still be mild.',
  },
  { kind: 'practice', skill: 'meaning-connotation', count: 2 },
  {
    kind: 'sorter',
    prompt: 'Careful: now find an opposite. “Negligent” means not careful enough with one’s duties. What is each of these words?',
    item: 'Word',
    buckets: ['The opposite', 'Nearly the same', 'Something else'],
    items: [
      { text: 'careless', bucket: 1, feedback: 'It is close in meaning. The exam often offers such a word as a trap.' },
      { text: 'slow', bucket: 2, feedback: 'Slow is about speed, not about care. A slow worker can be careful or not.' },
      { text: 'careful', bucket: 0, feedback: 'It is about care too, but on the other side: enough of it.' },
    ],
  },
  {
    kind: 'rule',
    text: 'For an opposite, stay with the same quality and go to the other side. Praise often turns into criticism, or the other way round. Cross out any word that means nearly the same.',
  },
  { kind: 'practice', skill: 'meaning-antonym', count: 2 },
  {
    kind: 'recap',
    text: 'Ask what the word says, and if it praises or criticizes. For the strongest or mildest word, put them on a line. For an opposite, keep the quality and go to the other side.',
  },
];
