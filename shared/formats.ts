// Only types here, or Zod gets into the web bundle.
import type { Stimulus } from './question.js';

/**
 * Every kind of passage, table, chart or picture that the app can show, with the only fields of its data that may
 * leave the database. They are sent before she answers, so never add a field that states the answer.
 * The API leaves out questions of any other kind. A new kind also needs its component in
 * `web/src/app/question/formats.ts` and its shape in `question.ts`.
 */
export const formats = {
  passage: ['title', 'paragraphs'],
  table: ['caption', 'columns', 'rows'],
  figure_series: ['renderer', 'figures'],
  chart: ['type', 'caption', 'xLabel', 'yLabel', 'unit', 'labels', 'series'],
} as const satisfies { [S in Stimulus as S['kind']]?: readonly (keyof S['data'])[] };

export type Format = keyof typeof formats;

/** `Object.hasOwn`, because every object also has a "constructor". */
export const isFormat = (kind: string): kind is Format => Object.hasOwn(formats, kind);
