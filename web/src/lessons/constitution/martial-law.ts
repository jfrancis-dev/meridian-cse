import type { Step } from '../../app/lessons/step-kinds';

/** The facts are from the 1987 Constitution. The comment above a step says where. */
export const martialLaw: readonly Step[] = [
  // Article VII, Section 18
  {
    kind: 'sorter',
    prompt: 'The President declares martial law because of a rebellion. What happens to each of these?',
    item: 'Item',
    buckets: ['Stops at once', 'Stays'],
    items: [
      { text: 'The Constitution', bucket: 1, feedback: 'Martial law does not suspend the Constitution. The power to declare it comes from the Constitution itself.' },
      { text: 'The civil courts', bucket: 1, feedback: 'Martial law does not take over the work of the civil courts.' },
      { text: 'Congress', bucket: 1, feedback: 'Martial law does not replace the bodies that make laws. Congress can even end martial law by a vote.' },
    ],
  },
  // Article VII, Section 18
  {
    kind: 'rule',
    text: 'Martial law is a power inside the Constitution, not above it. By itself, it does not replace the civil courts or Congress. It also does not automatically suspend the privilege of the writ of habeas corpus.',
  },
  // Article VII, Section 18
  {
    kind: 'scenario',
    prompt: 'When may the President declare martial law? Watch one fact at a time.',
    facts: [
      { name: 'What happened', text: 'A strong earthquake hit two towns' },
      { name: 'People', text: 'In danger' },
      { name: 'Plan', text: 'Martial law for 60 days' },
    ],
    asks: [
      {
        question: 'There is no invasion or rebellion. May the President declare martial law?',
        choices: [
          { text: 'No', right: true, feedback: 'Martial law needs an invasion or a rebellion. An earthquake is neither, even when people are in danger.' },
          { text: 'Yes', right: false, feedback: 'People are in danger. But the Constitution also asks for one of two events. Is an earthquake one of them?' },
        ],
      },
      {
        question: 'Now there is a rebellion, and public safety requires martial law. May the President declare it for 60 days?',
        change: { fact: 0, text: 'Armed rebels took two towns' },
        choices: [
          { text: 'No', right: false, feedback: 'Check the event, public safety and the time. Which one goes past a limit?' },
          { text: 'Yes', right: true, feedback: 'There is a rebellion, public safety requires it, and 60 days is the longest that the President may set.' },
        ],
      },
      {
        question: 'Now the plan is 90 days. May the President decide that alone?',
        change: { fact: 2, text: 'Martial law for 90 days' },
        choices: [
          { text: 'No', right: true, feedback: 'The President may set at most 60 days. Only Congress can make it longer, if the President asks.' },
          { text: 'Yes', right: false, feedback: 'The rebellion is still there. But how many days may the President set?' },
        ],
      },
    ],
  },
  // Article VII, Section 18
  {
    kind: 'rule',
    text: 'Others check the President. A report must reach Congress within 48 hours. Congress, voting jointly, can end martial law by a majority of all its Members. The Supreme Court can review its factual basis if any citizen files a case.',
  },
  // Article VII: treaty Section 21, amnesty Section 19, loan Section 20
  {
    kind: 'rule',
    text: 'Other powers need a partner. A treaty needs two-thirds of all the Senators. An amnesty needs a majority of all the Members of Congress. A foreign loan needs the Monetary Board’s agreement first.',
  },
  { kind: 'practice', skill: 'constitution-president', count: 3 },
  // Article VII, Section 18
  {
    kind: 'scenario',
    prompt: 'Careful: one step does not bring the next one with it. Martial law is in force because of a rebellion.',
    facts: [
      { name: 'Ramon', text: 'A civilian, held for rebellion' },
      { name: 'Civil courts', text: 'Open and working' },
      { name: 'Habeas corpus', text: 'No order about it' },
    ],
    asks: [
      {
        question: 'Does martial law give a military court the power to try Ramon?',
        choices: [
          { text: 'Yes', right: false, feedback: 'Look at the civil courts. While they can work, martial law gives military courts no power over civilians.' },
          { text: 'No', right: true, feedback: 'Ramon is a civilian, and the civil courts can work. So martial law gives military courts no power over him.' },
        ],
      },
      {
        question: 'Does martial law suspend the privilege of the writ of habeas corpus by itself?',
        choices: [
          { text: 'No', right: true, feedback: 'The Constitution says that this does not happen automatically. It is a separate step.' },
          { text: 'Yes', right: false, feedback: 'These are two separate steps. The President has taken only one of them.' },
        ],
      },
      {
        question: 'Now the privilege is suspended too. How long may Ramon be held without a charge in court?',
        change: { fact: 2, text: 'Privilege suspended' },
        choices: [
          { text: '48 hours', right: false, feedback: 'That is the time for the President’s report to Congress.' },
          { text: 'Three days', right: true, feedback: 'Even now, he must be charged in court within three days, or released.' },
          { text: '60 days', right: false, feedback: 'That is the longest that the President may set for the suspension, not for holding a person.' },
        ],
      },
    ],
  },
  // Article VII, Section 18
  {
    kind: 'recap',
    text: 'Every power of the President has a limit. For martial law: an invasion or a rebellion, public safety, and 60 days. Congress and the Supreme Court check it. The Constitution, the courts and Congress stay.',
    sources: [
      { title: '1987 Constitution of the Philippines (National Labor Relations Commission copy)', url: 'https://nlrc.dole.gov.ph/uploads/contents/eLibrary/1987-Constitution.pdf', locator: 'Article VII, Sections 18 to 21' },
    ],
  },
];
