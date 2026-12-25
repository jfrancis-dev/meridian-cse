/** Grades an answer. Positions count from 1, in the order the bank stores the options. */
export function grade(options: readonly { correct: boolean }[], chosen: number): { answer: number; correct: boolean } {
  const answer = options.findIndex((option) => option.correct) + 1;
  if (answer === 0) throw new Error('This question has no correct option.');
  return { answer, correct: chosen === answer };
}
