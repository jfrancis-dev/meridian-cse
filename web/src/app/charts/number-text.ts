/** A number as the bank has it, without separators, and "%" if that is its unit. Every other unit stands in the `yLabel`. */
export const numberText = (value: number, unit: string, minus: string): string =>
  `${value < 0 ? minus : ''}${Math.abs(value)}${unit === '%' ? '%' : ''}`;
