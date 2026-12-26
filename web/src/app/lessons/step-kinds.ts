import { Argument } from './steps/argument';
import { Bars } from './steps/bars';
import { Gaps } from './steps/gaps';
import { Highlight } from './steps/highlight';
import { Order } from './steps/order';
import { Recap } from './steps/recap';
import { Relation } from './steps/relation';
import { Rule } from './steps/rule';
import { Scenario } from './steps/scenario';
import { Sorter } from './steps/sorter';
import { Switch } from './steps/switch';
import { Venn } from './steps/venn';

/**
 * How each kind of step looks. A new kind adds its file in `steps/` and one line here. Its component has
 * `step = input.required<…>()`, and draws `<app-next-step />` as soon as she may go on.
 */
export const kinds = { rule: Rule, recap: Recap, sorter: Sorter, argument: Argument, relation: Relation, venn: Venn, switch: Switch, bars: Bars, gaps: Gaps, order: Order, highlight: Highlight, scenario: Scenario };

type DataOf<C extends new (...args: never[]) => { step: () => unknown }> = ReturnType<InstanceType<C>['step']>;
/** One step of a lesson. The lesson screen itself draws `practice`, with questions from the bank. */
export type Step =
  | { [K in keyof typeof kinds]: { kind: K } & DataOf<(typeof kinds)[K]> }[keyof typeof kinds]
  | { kind: 'practice'; skill: string; count: number };
