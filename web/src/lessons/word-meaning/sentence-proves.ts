import type { Step } from '../../app/lessons/step-kinds';

export const sentenceProves: readonly Step[] = [
  {
    kind: 'highlight',
    prompt: 'What does “terse” mean? Let the sentence tell you.',
    text: ['The mayor’s', 'terse reply,', 'only two words long,', 'surprised the reporters.'],
    asks: [
      {
        question: 'Which words show what a terse reply is like? Tap them.',
        choices: [
          { at: 0, right: false, feedback: 'That says who replied, not what the reply was like.' },
          { at: 2, right: true, feedback: 'These words describe the reply itself.' },
          { at: 3, right: false, feedback: 'That says how the reporters felt. Many kinds of replies can surprise people.' },
        ],
      },
      {
        question: 'So what does “terse” mean?',
        choices: [
          { text: 'Angry', right: false, feedback: 'An angry reply would suit the scene. But no words here show that the mayor was angry.' },
          { text: 'Short', right: true, feedback: '“Only two words long” proves it.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Before you look at the choices, find the words that show the meaning. They may explain the word, give an example of it, or show what it leads to.',
  },
  {
    kind: 'highlight',
    prompt: 'What does “reticent” mean? This time the clue is an opposite.',
    text: ['Leo’s brother', 'speaks up at every meeting.', 'Leo,', 'by contrast, is reticent.'],
    asks: [
      {
        question: 'Which words show what a reticent person does not do?',
        choices: [
          { at: 0, right: false, feedback: 'That says who Leo is compared with. What does this brother do?' },
          { at: 1, right: true, feedback: '“By contrast” turns this around. So Leo does not speak up.' },
          { at: 2, right: false, feedback: 'That says who is reticent, not what the word means.' },
        ],
      },
      {
        question: 'So what does “reticent” mean?',
        choices: [
          { text: 'Unwilling to speak', right: true, feedback: 'That is the opposite of speaking up at every meeting.' },
          { text: 'Often absent', right: false, feedback: 'The clue is about speaking up, not about coming to meetings.' },
          { text: 'Easily angered', right: false, feedback: 'No words here show any anger.' },
        ],
      },
    ],
  },
  {
    kind: 'rule',
    text: 'Words like “by contrast” and “unlike” point to an opposite. Turn that clue around. And if a meaning only suits the scene, but no words show it, don’t choose it.',
  },
  { kind: 'practice', skill: 'meaning-context', count: 3 },
  {
    kind: 'highlight',
    prompt: 'Careful: one meaning suits the scene, but nothing proves it. What does “ravenous” mean?',
    text: ['After the night shift,', 'Noel was ravenous.', 'He went home', 'and finished three plates of rice.'],
    asks: [
      {
        question: 'Which words show best what “ravenous” means?',
        choices: [
          { at: 0, right: false, feedback: 'That only sets the scene. After work, people can feel many things.' },
          { at: 2, right: false, feedback: 'People go home after work in any mood.' },
          { at: 3, right: true, feedback: 'This shows what he needed: a lot of food.' },
        ],
      },
      {
        question: 'So what does “ravenous” mean?',
        choices: [
          { text: 'Very tired', right: false, feedback: 'It suits a night shift. But three plates of rice don’t show that he was tired.' },
          { text: 'Very pleased', right: false, feedback: 'Maybe he was. But no words show it.' },
          { text: 'Very hungry', right: true, feedback: 'Three plates of rice show it.' },
        ],
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Cover the choices. Find the words that show the meaning, and say it in your own words. Then choose the meaning that those words prove, not one that only suits the scene.',
  },
];
