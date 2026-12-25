import type { InputSignal, Type } from '@angular/core';
import type { Format } from '../../../../shared/formats';
import type { Stimulus } from '../../../../shared/question';
import { DataTable } from './data-table';
import { Passage } from './passage';

/** Draws each kind in `shared/formats.ts`. One that is missing here, or takes other `data`, does not compile. */
export const components: {
  [K in Format]: Type<{ data: InputSignal<Extract<Stimulus, { kind: K }>['data']> }>;
} = {
  passage: Passage,
  table: DataTable,
};
