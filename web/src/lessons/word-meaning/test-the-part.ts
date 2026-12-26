import type { Step } from '../../app/lessons/step-kinds';

export const testThePart: readonly Step[] = [
  {
    kind: 'sorter',
    prompt: 'What does “in-” do in each word? It can make the opposite, or it can mean “in” or “into”.',
    item: 'Word',
    buckets: ['The opposite', 'In or into'],
    items: [
      { text: 'incomplete', bucket: 0, feedback: '“Not complete” makes sense. “Into complete” does not.' },
      { text: 'inhale', bucket: 1, feedback: 'To inhale is to breathe air in. It does not mean “not to breathe”.' },
      { text: 'indirect', bucket: 0, feedback: 'An indirect answer is not direct. So “in-” means “not” here.' },
      { text: 'inject', bucket: 1, feedback: 'To inject a medicine is to put it into the body with a needle.' },
    ],
  },
  {
    kind: 'rule',
    text: 'The same word part can have more than one meaning. So don’t trust the first one that you remember. Put each meaning into the whole word, and keep the one that makes sense.',
  },
  {
    kind: 'sorter',
    prompt: '“Ped” often means foot. But another root looks the same. Is there a foot in each word?',
    item: 'Word',
    buckets: ['About feet', 'Not about feet'],
    items: [
      { text: 'pedal', bucket: 0, feedback: 'You push a pedal with your foot.' },
      {
        text: 'pediatrician',
        bucket: 1,
        feedback: 'A pediatrician is a doctor for children. This “ped” is another root, and it means child.',
      },
      { text: 'pedestrian', bucket: 0, feedback: 'A pedestrian is a person who goes on foot.' },
    ],
  },
  {
    kind: 'rule',
    text: 'The same letters don’t prove the same root. If one word does not belong, say what each word means. The odd one has nothing to do with the meaning of the root.',
  },
  {
    kind: 'order',
    prompt: '“The school thanked its benefactor.” Build the meaning from the parts.',
    line: ['bene', 'fact', 'or'],
    asks: [
      {
        question: '“Bene” means good, “fact” means do or make, and “-or” can name a person. So what is a benefactor?',
        choices: [
          {
            text: 'Someone who gets help',
            right: false,
            feedback: '“Fact” means do. This person does the good thing. The one who gets it is a beneficiary.',
            line: ['good', 'get', 'person'],
          },
          {
            text: 'Someone who does good',
            right: true,
            feedback: 'A benefactor helps others, often with money.',
            line: ['good', 'do', 'person'],
          },
          {
            text: 'Something that is true',
            right: false,
            feedback: 'That is the word “fact” by itself. Here it is a root.',
            line: ['good', 'true', 'thing'],
          },
        ],
      },
      {
        question: 'Now one part changes: “male-” means badly. So what is a malefactor?',
        choices: [
          {
            text: 'A man who makes things',
            right: false,
            feedback: 'Here “male-” says nothing about men. Use the meaning that is given.',
            line: ['man', 'make', 'person'],
          },
          {
            text: 'Someone who does wrong',
            right: true,
            feedback: 'You may never have seen this word. But its parts lead you there.',
            line: ['badly', 'do', 'person'],
          },
        ],
      },
    ],
  },
  { kind: 'practice', skill: 'meaning-roots', count: 3 },
  {
    kind: 'highlight',
    prompt: 'Careful: the parts can mislead you. What does “invaluable” mean?',
    text: ['On the foggy trail,', 'the guide’s advice', 'was invaluable:', 'without it, we would be lost.'],
    asks: [
      {
        question: 'Which words show what the advice was worth?',
        choices: [
          { at: 0, right: false, feedback: 'That only sets the scene. It does not judge the advice.' },
          { at: 1, right: false, feedback: 'That says what was invaluable, not how good it was.' },
          { at: 3, right: true, feedback: 'The advice saved the group. So it was worth a lot.' },
        ],
      },
      {
        question: 'So what does “invaluable” mean?',
        choices: [
          { text: 'Worth nothing', right: false, feedback: 'The parts seem to say that. But this advice saved the group.' },
          {
            text: 'Extremely useful',
            right: true,
            feedback: '“In-” does mean “not” here, but in another way: you can’t put a value on it, because it is worth so much.',
          },
          { text: 'Hard to follow', right: false, feedback: 'No words say that the advice was hard to follow.' },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Split the word. Give each part a meaning, and put them together. Then test the result in the whole word and in the sentence. The parts give you a guess. The sentence decides.',
  },
];
