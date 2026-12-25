import { z } from 'zod';

/**
 * One figure of a series, or the picture of an option. It says only what is drawn. The bank's `alt` is not here,
 * because one of them states the pattern.
 */
const figure = z.object({
  dot: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
  bars: z.number().int().min(1).max(6),
});
export type Figure = z.infer<typeof figure>;

/**
 * A chart, with the limits that its layout is measured for. The bank's `alt` is not here: it is free text that could
 * state the answer. The app says the values in words itself.
 */
const chart = z
  .object({
    type: z.enum(['bar', 'line', 'pie']),
    caption: z.string(),
    xLabel: z.string(),
    yLabel: z.string(),
    unit: z.string(),
    labels: z.array(z.string()).min(2).max(7),
    series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })).min(1).max(2),
  })
  .refine(({ type, labels, series }) => {
    if (series.some(({ values }) => values.length !== labels.length)) return false;
    if (type === 'bar') return labels.length * series.length <= 10;
    return type === 'line' || (series.length === 1 && labels.length <= 5 && series[0]!.values.every((value) => value > 0));
  }, 'The app cannot draw this chart.');
export type Chart = z.infer<typeof chart>;

/** What a question is about, shown above it. */
export const stimulus = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('passage'),
    data: z.object({ title: z.string(), paragraphs: z.array(z.string()) }),
  }),
  z.object({
    kind: z.literal('table'),
    data: z.object({
      caption: z.string(),
      columns: z.array(z.string()),
      rows: z.array(z.array(z.union([z.string(), z.number()]))),
    }),
  }),
  z.object({ kind: z.literal('chart'), data: chart }),
  z.object({
    kind: z.literal('figure_series'),
    data: z.object({ renderer: z.literal('dot-and-bars'), figures: z.array(figure).min(3).max(5) }),
  }),
]);
export type Stimulus = z.infer<typeof stimulus>;

const option = z.object({
  position: z.literal([1, 2, 3, 4]),
  body: z.string(),
  visual: figure.nullable(),
});

/**
 * A question before it is answered. It has no field that could reveal the answer, and parsing
 * drops every field that is not listed here. The options are already shuffled.
 */
export const publicQuestion = z.object({
  id: z.uuid(),
  version: z.number().int(),
  topic: z.string(),
  skill: z.string(),
  stem: z.string(),
  stimulus: stimulus.nullable(),
  options: z
    .array(option)
    .length(4)
    .refine((all) => new Set(all.map((o) => o.position)).size === all.length, 'Positions must differ.'),
});
export type PublicQuestion = z.infer<typeof publicQuestion>;
