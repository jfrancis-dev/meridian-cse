import type { Step } from '../../app/lessons/step-kinds';

/** The facts are from the 1987 Constitution and the two International Covenants. The comment above a step says where. */
export const everyPerson: readonly Step[] = [
  // Constitution, Article III, Sections 12(1) and 1; Article V, Section 1
  {
    kind: 'sorter',
    prompt: 'The police in Cebu arrest Kenji, an engineer from another country. Who has each right under the Philippine Constitution?',
    item: 'Right',
    buckets: ['Kenji has it too', 'Only citizens'],
    items: [
      { text: 'To remain silent', bucket: 0, feedback: 'The Bill of Rights gives this to “any person” under investigation for an offense.' },
      { text: 'To have a lawyer', bucket: 0, feedback: 'This is for “any person” too. If he can’t pay for a lawyer, he must be given one.' },
      { text: 'To due process of law', bucket: 0, feedback: 'The Constitution says that “no person” may lose life, liberty or property without it. It does not say “no citizen”.' },
      { text: 'To vote in Philippine elections', bucket: 1, feedback: 'Article V gives the vote to citizens of the Philippines who are at least 18 and meet its other conditions.' },
    ],
  },
  // The same words of the Constitution as in the step before
  {
    kind: 'rule',
    text: 'Read whom the text names. “Any person”, “no person” and “everyone” include foreigners. “Every citizen” does not. If the text does not say “citizen”, don’t add that word yourself.',
  },
  // Covenant on Civil and Political Rights, Articles 25(b), 14(1) and 2(1)
  {
    kind: 'scenario',
    prompt: 'This country has joined the International Covenant on Civil and Political Rights. Does the Covenant give Ana this right there?',
    facts: [
      { name: 'Ana', text: 'A citizen of this country' },
      { name: 'Right', text: 'To vote' },
    ],
    asks: [
      {
        question: 'Does she have this right?',
        choices: [
          { text: 'Yes', right: true, feedback: 'Article 25 gives the vote to “every citizen”, and Ana is one.' },
          { text: 'No', right: false, feedback: 'Article 25 gives the vote to “every citizen”. Look at who Ana is.' },
        ],
      },
      {
        question: 'Now Ana is a visitor from another country. Does she have this right?',
        change: { fact: 0, text: 'A visitor from another country' },
        choices: [
          { text: 'Yes', right: false, feedback: 'Visitors have many rights there. But Article 25 names a smaller group. Which one?' },
          { text: 'No', right: true, feedback: 'Article 25 says “every citizen”. Ana is not a citizen of this country.' },
        ],
      },
      {
        question: 'Now it is about a fair hearing in court. Does the visitor have this right?',
        change: { fact: 1, text: 'To a fair hearing' },
        choices: [
          { text: 'Yes', right: true, feedback: 'Article 14 says “everyone”. And the country must ensure these rights to all people in its territory and under its jurisdiction.' },
          { text: 'No', right: false, feedback: 'Voting is for “every citizen”. Is a fair hearing for citizens too, or for “everyone”?' },
        ],
      },
    ],
  },
  // Covenant on Civil and Political Rights, Article 14; Covenant on Economic, Social and Cultural Rights, Articles 2(1) (step by step) and 9 (social security)
  {
    kind: 'rule',
    text: 'There are two Covenants. One has civil and political rights, such as a fair trial. The other has economic, social and cultural rights, such as social security. A country may achieve those step by step, as its resources allow.',
  },
  // Covenant on Economic, Social and Cultural Rights, Article 2(3)
  {
    kind: 'rule',
    text: 'That second Covenant has an exception to “everyone”. A developing country may decide how far it guarantees the economic rights in it to people who are not its citizens. It must keep human rights and its economy in mind.',
  },
  { kind: 'practice', skill: 'rights-concepts', count: 2 },
  // Covenant on Civil and Political Rights, Articles 9(2), 14(2) and 14(3)(f)
  {
    kind: 'rule',
    text: 'An arrested person must be told why at the time of arrest. An accused person is presumed innocent until proved guilty, and gets a free interpreter if he can’t understand or speak the language of the court.',
  },
  { kind: 'practice', skill: 'rights-civil', count: 2 },
  // Constitution, Article III, Sections 5 and 7
  {
    kind: 'scenario',
    prompt: 'Careful: each right has its own words. Mei comes from another country and studies in Manila. What does the Philippine Constitution say?',
    facts: [
      { name: 'Mei', text: 'Not a citizen of the Philippines' },
      { name: 'She wants', text: 'To practice her religion' },
    ],
    asks: [
      {
        question: 'Does the Bill of Rights protect this for her too?',
        choices: [
          { text: 'Yes', right: true, feedback: 'Section 5 protects the free exercise of religion “without discrimination or preference”. It does not name only citizens.' },
          { text: 'No', right: false, feedback: 'Section 5 does not name only citizens. So don’t add that word.' },
        ],
      },
      {
        question: 'Now she wants to see official records. Section 7 says that access “shall be afforded the citizen”. Does it give her this right?',
        change: { fact: 1, text: 'To see official records' },
        choices: [
          { text: 'Yes', right: false, feedback: 'Read the last word of the quote again. Is Mei one?' },
          { text: 'No', right: true, feedback: 'Here the text names the citizen, and Mei is not one.' },
        ],
      },
    ],
  },
  // Constitution, Article III, Sections 12(1) and 1; Article V, Section 1; Covenant on Economic, Social and Cultural Rights, Article 2(3)
  {
    kind: 'recap',
    text: 'Don’t ask first where a person comes from. Ask whom the text names. “Any person” and “everyone” include foreigners. “Every citizen”, as for the vote, does not. One exception: economic rights in a developing country.',
    sources: [
      { title: '1987 Constitution of the Philippines (National Labor Relations Commission copy)', url: 'https://nlrc.dole.gov.ph/uploads/contents/eLibrary/1987-Constitution.pdf', locator: 'Article III, Sections 1, 5, 7 and 12(1); Article V, Section 1' },
      { title: 'International Covenant on Civil and Political Rights (United Nations Treaty Series)', url: 'https://treaties.un.org/doc/publication/unts/volume%20999/volume-999-i-14668-english.pdf', locator: 'Articles 2(1), 9(2), 14 and 25' },
      { title: 'International Covenant on Economic, Social and Cultural Rights (United Nations Treaty Collection)', url: 'https://treaties.un.org/doc/Treaties/1976/01/19760103%2009-57%20PM/Ch_IV_03.pdf', locator: 'Articles 2(1), 2(3) and 9' },
    ],
  },
];
