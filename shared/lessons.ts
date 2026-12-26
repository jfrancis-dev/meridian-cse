// Every lesson. The API, the bank test and other modules read this list; the steps are in `web/src/lessons/`.
// Nothing from Zod in this file, or it gets into the first bundle of the web app.

export interface LessonInfo {
  /** Permanent, because her progress and her XP point to it. */
  slug: string;
  topic: string;
  /** Skill ids of the bank. A `practice` step may use only these. */
  skills: readonly string[];
  title: string;
  minutes: number;
}

/** In the order she sees them. A new lesson adds one line here, and one in `web/src/lessons/contents.ts`. */
export const lessons = [
  { slug: 'must-be-true', topic: 'assumptions', skills: ['conclusion-must'], title: 'Must it be true?', minutes: 7 },
  { slug: 'take-it-away', topic: 'assumptions', skills: ['assumption-find'], title: 'Take it away and see', minutes: 7 },
  { slug: 'what-else', topic: 'assumptions', skills: ['assumption-causal', 'argument-evidence'], title: 'What else could explain it?', minutes: 8 },
  { slug: 'exact-sentence', topic: 'word-analogy', skills: ['analogy-worker'], title: 'Make the sentence exact', minutes: 7 },
  { slug: 'which-way', topic: 'word-analogy', skills: ['analogy-cause', 'analogy-degree'], title: 'Which way does it run?', minutes: 8 },
  { slug: 'draw-it', topic: 'logic', skills: ['logic-syllogism'], title: 'Draw it before you trust it', minutes: 8 },
  { slug: 'if-then', topic: 'logic', skills: ['logic-conditional'], title: 'Which way does “if” point?', minutes: 8 },
  { slug: 'sure-place', topic: 'logic', skills: ['logic-ordering'], title: 'Start with the sure place', minutes: 8 },
  { slug: 'sentence-proves', topic: 'word-meaning', skills: ['meaning-context'], title: 'Let the sentence prove it', minutes: 7 },
  { slug: 'test-the-part', topic: 'word-meaning', skills: ['meaning-roots'], title: 'Test the word part', minutes: 8 },
  { slug: 'praise-or-insult', topic: 'word-meaning', skills: ['meaning-connotation', 'meaning-antonym'], title: 'Praise, plain or insult?', minutes: 8 },
  { slug: 'same-size-pieces', topic: 'basic-operations', skills: ['operations-fraction'], title: 'Same-size pieces first', minutes: 8 },
  { slug: 'what-is-left', topic: 'word-problems', skills: ['problems-percent'], title: 'Percent of what is left', minutes: 8 },
  { slug: 'look-at-gaps', topic: 'number-sequence', skills: ['sequence-changing'], title: 'Look at the gaps', minutes: 7 },
  { slug: 'jump-or-percent', topic: 'data-interpretation', skills: ['data-percent'], title: 'Big jump or big percent?', minutes: 8 },
  { slug: 'link-first', topic: 'sentence-completion', skills: ['completion-transition'], title: 'Find the link before the word', minutes: 7 },
  { slug: 'beside-its-word', topic: 'sentence-structure', skills: ['structure-modifier'], title: 'Put it beside its word', minutes: 7 },
  { slug: 'who-is-she', topic: 'paragraph-organization', skills: ['organize-order'], title: 'Who is “she”?', minutes: 8 },
  { slug: 'real-subject', topic: 'error-recognition', skills: ['error-agreement'], title: 'Find the real subject', minutes: 7 },
  { slug: 'point-to-proof', topic: 'reading-comprehension', skills: ['reading-inference'], title: 'Point to the proof', minutes: 8 },
  { slug: 'martial-law', topic: 'constitution', skills: ['constitution-president'], title: 'What stops under martial law?', minutes: 8 },
  { slug: 'gift-or-favor', topic: 'ra-6713', skills: ['ethics-gifts'], title: 'A gift by any other name', minutes: 8 },
  { slug: 'every-person', topic: 'human-rights', skills: ['rights-concepts', 'rights-civil'], title: 'Every person, or only citizens?', minutes: 8 },
  { slug: 'what-next', topic: 'environment', skills: ['environment-waste'], title: 'What happens to it next?', minutes: 7 },
] as const satisfies readonly LessonInfo[];

/** The names of their topics, exactly as in the bank, so that the list of lessons needs no reply for them. */
export const topicNames: Record<(typeof lessons)[number]['topic'], string> = {
  assumptions: 'Identifying assumptions and drawing conclusions',
  'word-analogy': 'Word analogy',
  logic: 'Symbolic logic and abstract reasoning',
  'word-meaning': 'Word meaning',
  'basic-operations': 'Basic operations',
  'word-problems': 'Word problems',
  'number-sequence': 'Number sequence',
  'data-interpretation': 'Data interpretation',
  'sentence-completion': 'Sentence completion',
  'sentence-structure': 'Sentence structure',
  'paragraph-organization': 'Paragraph organization',
  'error-recognition': 'Error recognition',
  'reading-comprehension': 'Reading comprehension',
  constitution: 'Philippine Constitution',
  'ra-6713': 'RA 6713: Code of Conduct and Ethical Standards',
  'human-rights': 'Peace and human rights issues and concepts',
  environment: 'Environment management and protection',
};

export type LessonSlug = (typeof lessons)[number]['slug'];
