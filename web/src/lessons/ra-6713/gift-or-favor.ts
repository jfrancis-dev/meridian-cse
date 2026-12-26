import type { Step } from '../../app/lessons/step-kinds';

/** The facts are from the Republic Act No. 6713. The comment above a step says where. */
export const giftOrFavor: readonly Step[] = [
  // Sections 3(c), 3(d) and 7(d)
  {
    kind: 'sorter',
    prompt: 'A permit clerk did not ask for any of these. What does RA 6713 say?',
    item: 'Gift',
    buckets: ['May accept', 'Must refuse'],
    items: [
      { text: 'A washing machine from an applicant, “for the New Year”', bucket: 1, feedback: 'It is costly, and it comes from someone whose permit her office decides on. A holiday does not change that.' },
      { text: 'A cheap calendar that a store gives to everyone', bucket: 0, feedback: 'It is worth little, she did not ask for it, and the store wants no favor for it.' },
      { text: 'A cup of coffee from an applicant, “so that my papers move faster”', bucket: 1, feedback: 'It is cheap. But it is given for a favor, so the low price does not help.' },
    ],
  },
  // Sections 3(c), 3(d) and 7(d)
  {
    kind: 'rule',
    text: 'Look at the value and the purpose. RA 6713 leaves out a small gift only if nobody asked for it and it is not given for a favor. A family celebration or a holiday does not excuse a costly gift.',
  },
  // Sections 7(d) and 3(e)
  {
    kind: 'scenario',
    prompt: 'Lea checks if restaurants are clean. May she accept this? Watch one fact at a time.',
    facts: [
      { name: 'Offer', text: 'A free party for 50 guests' },
      { name: 'From', text: 'The owner of a restaurant that she checks' },
      { name: 'Asked for', text: 'No' },
    ],
    asks: [
      {
        question: 'It is a party, not a thing. May she accept it?',
        choices: [
          { text: 'No', right: true, feedback: 'The law names favors and entertainment too, not only things. And this owner depends on her work.' },
          { text: 'Yes', right: false, feedback: 'The law does not stop at things. What else could the owner give her?' },
        ],
      },
      {
        question: 'Now he offers a loan without interest. She will pay it back. May she accept it?',
        change: { fact: 0, text: 'A loan without interest' },
        choices: [
          { text: 'No', right: true, feedback: 'Section 7(d) also names loans. That she pays it back does not change this.' },
          { text: 'Yes', right: false, feedback: 'She will return the money. But look at who lends it, and why he may want to please her.' },
        ],
      },
      {
        question: 'Now the same loan comes from her mother, who has no business with Lea’s office. May she accept it?',
        change: { fact: 1, text: 'Her mother' },
        choices: [
          { text: 'No', right: false, feedback: 'The ban is about her duties and her office. Does this loan touch them?' },
          { text: 'Yes', right: true, feedback: 'The ban covers what comes with her duties or touches the work of her office. This loan does neither.' },
        ],
      },
    ],
  },
  // Sections 7(d) and 3(d); stricter rules: Section 13
  {
    kind: 'rule',
    text: 'Section 7(d) bans asking as well as accepting, directly or through another person. It covers gifts, favors, entertainment and loans that come with her duties or touch the work of her office. An agency may have stricter rules.',
  },
  // Section 7(d)(i) and (iii)
  {
    kind: 'rule',
    text: 'From a foreign government, she may keep a small souvenir. If it pays for a trip abroad, the trip must be appropriate or serve the country’s interests, and the head of her office must permit it.',
  },
  { kind: 'practice', skill: 'ethics-gifts', count: 3 },
  // Sections 3(c), 3(d) and 7(d)
  {
    kind: 'scenario',
    prompt: 'Careful: a low value or a price can hide a favor. Ben inspects boats.',
    facts: [
      { name: 'Offer', text: 'A cheap pen' },
      { name: 'From', text: 'A boat owner' },
      { name: 'Why', text: 'He wants Ben to skip a safety check' },
    ],
    asks: [
      {
        question: 'The pen is worth very little. May Ben accept it?',
        choices: [
          { text: 'Yes', right: false, feedback: 'The value is low. But read why the owner gives it.' },
          { text: 'No', right: true, feedback: 'It is given for a favor. Then a low value does not excuse it.' },
        ],
      },
      {
        question: 'Now the owner “sells” Ben a nearly new motorcycle for ₱500. Can the law treat this as a gift?',
        change: { fact: 0, text: 'A motorcycle “sold” for ₱500' },
        choices: [
          { text: 'Yes', right: true, feedback: 'The low price only makes it look like a sale. The word “gift” in the law covers that too.' },
          { text: 'No', right: false, feedback: 'Ben pays something. But is ₱500 a real price for a nearly new motorcycle?' },
        ],
      },
    ],
  },
  // Sections 3(c), 3(d) and 7(d)
  {
    kind: 'recap',
    text: 'First ask if it touches the work of the office. Then ask what it is worth and what the giver wants. A holiday, a low value or a “sale” does not excuse a gift that is given for a favor.',
    sources: [
      { title: 'Republic Act No. 6713 (Office of the Ombudsman copy)', url: 'https://www.ombudsman.gov.ph/docs/republicacts/Republic_Act_No_6713.pdf', locator: 'Sections 3(c) to 3(e), 7(d) and 13' },
    ],
  },
];
