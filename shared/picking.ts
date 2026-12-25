// What a practice is made of (SPEC section 10). Without Zod, because the web reads a constant from here.

/** The starting test: 10 questions from each of the four subtests. */
export const diagnosticSize = 40;

/** Her last 10 answers in one skill. */
export interface SkillAnswers {
  skill: string;
  answers: number;
  correct: number;
}

/** The 5 of these skills that she is weakest in. The score is only for picking: she never sees it. */
export function weakestSkills(skills: string[], answers: SkillAnswers[], random: () => number): string[] {
  const known = new Map(answers.map((a) => [a.skill, a]));
  return skills
    .map((skill) => {
      const { correct, answers } = known.get(skill) ?? { correct: 0, answers: 0 };
      return { skill, score: (correct + 1) / (answers + 2), tie: random() };
    })
    .sort((a, b) => a.score - b.score || a.tie - b.tie)
    .slice(0, 5)
    .map(({ skill }) => skill);
}
