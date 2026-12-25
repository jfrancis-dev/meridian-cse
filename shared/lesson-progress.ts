import { z } from 'zod';

/** Where she is in a lesson. `step` counts from 0. A lesson that was completed once stays completed. */
export const lessonPlace = z.object({ step: z.number().int().min(0).max(99), completed: z.boolean() });
export type LessonPlace = z.infer<typeof lessonPlace>;

/** Only the lessons she has a place in. */
export const lessonList = z.object({ lessons: z.array(lessonPlace.extend({ slug: z.string() })) });
export type LessonList = z.infer<typeof lessonList>;
