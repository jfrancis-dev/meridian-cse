import type { InputSignal, Type } from '@angular/core';
import type { Format } from '../../../../shared/formats';
import type { Figure, Stimulus } from '../../../../shared/question';
import { Chart } from '../charts/chart';
import { FigurePicture } from '../figures/figure';
import { FigureSeries } from '../figures/figure-series';
import { DataTable } from './data-table';
import { Passage } from './passage';

/** Draws each kind in `shared/formats.ts`. One that is missing here, or takes other `data`, does not compile. */
export const components: {
  [K in Format]: Type<{ data: InputSignal<Extract<Stimulus, { kind: K }>['data']> }>;
} = {
  passage: Passage,
  table: DataTable,
  figure_series: FigureSeries,
  chart: Chart,
};

/** Draws the picture of an option. Null: no module draws them, and the options show their words. */
export const optionPicture: Type<{ data: InputSignal<Figure> }> | null = FigurePicture;
