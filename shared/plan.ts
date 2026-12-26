// The daily plan (SPEC section 10). Without Zod, because the web reads it at run time.
import type { Today } from './quiz.js';

/** For each question: 75 seconds to answer, as in the exam, and a moment to read why. */
const minutesEach = 1.5;

/** The minutes a day that she can choose. */
export const dailyChoices = [15, 30, 45] as const;

/** Her daily minutes as questions. A session takes at most 50. */
export const planSize = (minutes: number) => Math.min(50, Math.max(1, Math.round(minutes / minutesEach)));

/** The part of the plan that a lesson takes. */
export const lessonQuestions = (minutes: number) => Math.ceil(minutes / minutesEach);

/** About how long this many questions take her. */
export const minutesFor = (questions: number) => Math.ceil(questions * minutesEach);

/**
 * The day is a budget. Every answer of today counts, right or wrong, from any session, and so does every lesson that she
 * finished today for the first time. So `left` never grows during a day, and a plan that is done stays done, unless she
 * chooses more minutes.
 */
export function planFor(dailyMinutes: number, answers: number, lessonMinutes: number[]): Today['plan'] {
  const size = planSize(dailyMinutes);
  const lessons = lessonMinutes.reduce((sum, minutes) => sum + lessonQuestions(minutes), 0);
  return { size, left: Math.max(0, size - answers - lessons), lessonDone: lessonMinutes.length > 0 };
}

/** The lesson that a module offers for the plan. */
export interface NextLesson {
  label: string;
  link: string;
  /** Without it, the lesson always fits. */
  minutes?: number;
  /** She was in it before, so it fits too. */
  started?: boolean;
}

type Place = NonNullable<Today['open']>;

export type Step =
  | { kind: 'done' }
  | { kind: 'reviews'; count: number }
  /** `open` is null if she never started it. */
  | { kind: 'diagnostic'; open: Place | null }
  | { kind: 'lesson'; label: string; link: string }
  | { kind: 'continue'; open: Place }
  | { kind: 'practice'; count: number };

const unfinished = (place: Place) => place.answered < place.total;

/** What comes before a lesson, or null if it may be the turn of one. */
function beforeLesson({ plan, due, diagnostic }: Today): Step | null {
  if (plan.left === 0) return { kind: 'done' };
  if (due > 0) return { kind: 'reviews', count: Math.min(due, plan.left) };
  // Before the lesson, because it tells the picking what she is weak in.
  if (diagnostic === null) return { kind: 'diagnostic', open: null };
  // Undefined if the starting test isn't built.
  if (diagnostic && !diagnostic.finished && unfinished(diagnostic)) return { kind: 'diagnostic', open: diagnostic };
  return null;
}

/** True if `nextStep` has to know the next lesson. */
export const needsLesson = (today: Today) => !today.plan.lessonDone && beforeLesson(today) === null;

/** What she does next. At most one lesson a day, and only if the plan still has room for it. */
export function nextStep(today: Today, lesson: NextLesson | null): Step {
  const before = beforeLesson(today);
  if (before) return before;
  const { plan, open } = today;
  if (lesson && !plan.lessonDone && (lesson.started || lessonQuestions(lesson.minutes ?? 0) <= plan.left))
    return { kind: 'lesson', label: lesson.label, link: lesson.link };
  if (open && unfinished(open)) return { kind: 'continue', open };
  return { kind: 'practice', count: plan.left };
}
