import { TestBed } from '@angular/core/testing';
import type { Chart as ChartData } from '../../../../shared/question';
import { Chart } from './chart';

async function show(change: Partial<ChartData>): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Chart);
  fixture.componentRef.setInput('data', { ...members, ...change });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const members: ChartData = {
  type: 'bar', caption: 'Members of a club. It had 2,000 at the end of 2021.', xLabel: 'Year', yLabel: 'Change (%)', unit: '%',
  labels: ['2022', '2023', '2024', '2025'], series: [{ name: 'Members', values: [20, 10, -25, 0] }],
};
const fees: Partial<ChartData> = {
  xLabel: 'Section', yLabel: 'Fees (thousand pesos)', unit: 'thousand pesos', labels: ['Fish', 'Vegetables'],
  series: [{ name: 'Target', values: [120, 40] }, { name: 'Actual', values: [108, 54] }],
};
const prices: Partial<ChartData> = {
  type: 'line', unit: 'pesos', labels: ['January', 'May', 'June'],
  series: [{ name: 'Rice', values: [40, 60, 90] }, { name: 'Noodles', values: [80, 60, 45] }],
};
const blood: Partial<ChartData> = {
  type: 'pie', yLabel: 'Share of the donors', labels: ['O', 'B', 'A', 'AB'], series: [{ name: 'Share', values: [45, 25, 24, 6] }],
};

const all = (element: Element, selector: string) => [...element.querySelectorAll(selector)];
const texts = (element: Element, selector: string) => all(element, selector).map((e) => e.textContent!.trim());
/** Numbers in % from these attributes. */
const places = (element: Element, ...names: string[]) => names.map((name) => parseFloat(element.getAttribute(name)!));
const seconds = (element: Element, selector: string) => all(element, selector).map((e) => e.classList.contains('second'));

test('bars start at the zero line, up or down, as high as their values, with the number at the far end', async () => {
  const element = await show({});
  const zero = places(element.querySelector('.zero')!, 'y1')[0]!;
  const bars = all(element, '.plot rect').map((bar) => places(bar, 'x', 'width', 'y', 'height') as [number, number, number, number]);
  const numbers = all(element, '.plot text');
  expect(numbers.map((n) => n.textContent)).toEqual(['20%', '10%', '−25%', '0%']);
  [20, 10, -25, 0].forEach((value, i) => {
    const [x, width, y, height] = bars[i]!;
    expect(value < 0 ? y : y + height).toBeCloseTo(zero);
    expect(height / bars[0]![3]).toBeCloseTo(Math.abs(value) / 20);
    const [middle, at] = places(numbers[i]!, 'x', 'y');
    expect(middle).toBeCloseTo(x + width / 2);
    expect(middle).toBeCloseTo(25 * i + 12.5); // in the middle of its label
    expect(at).toBeCloseTo(value < 0 ? y + height : y);
    expect(numbers[i]!.getAttribute('dy')!.startsWith('-')).toBe(value >= 0);
    // There is room for the number.
    expect(y).toBeGreaterThanOrEqual(15);
    expect(y + height).toBeLessThanOrEqual(85.001);
  });
  expect(all(element, 'ul')).toEqual([]);
  expect(texts(element, '.labels span')).toEqual(['2022', '2023', '2024', '2025']);
  expect(element.querySelector('p')!.textContent).toBe(members.caption);
});

test('two series of bars stand side by side, filled and hollow, as in the legend', async () => {
  const element = await show(fees);
  expect(texts(element, '.plot text')).toEqual(['120', '40', '108', '54']);
  expect(seconds(element, '.plot rect')).toEqual([false, false, true, true]);
  expect(texts(element, 'li')).toEqual(['Target', 'Actual']);
  expect(seconds(element, 'li svg')).toEqual([false, true]);
  expect(all(element, 'li rect')).toHaveLength(2);
  const [target, , actual] = all(element, '.plot rect').map((bar) => places(bar, 'x', 'width', 'height') as [number, number, number]);
  expect(target![0] + target![1]).toBeCloseTo(actual![0]);
  expect(actual![2] / target![2]).toBeCloseTo(108 / 120);
});

test('two lines are solid and dashed, and where they cross or meet, their numbers stay above and below', async () => {
  const element = await show(prices);
  expect(texts(element, '.plot text')).toEqual(['40', '60', '90', '80', '60', '45']);
  expect(all(element, '.plot text').map((n) => (n.getAttribute('dy')!.startsWith('-') ? 'above' : 'below'))).toEqual([
    'below', 'above', 'above', 'above', 'below', 'below',
  ]);
  expect(seconds(element, '.plot .join')).toEqual([false, false, true, true]);
  expect(seconds(element, '.plot circle')).toEqual([false, false, false, true, true, true]);
  expect([all(element, 'li line').length, all(element, 'li circle').length]).toEqual([2, 2]);
  const points = all(element, '.plot circle').map((dot) => places(dot, 'cx', 'cy'));
  all(element, '.plot .join').forEach((join, i) => {
    const from = i < 2 ? i : i + 1;
    expect(places(join, 'x1', 'y1', 'x2', 'y2')).toEqual([...points[from]!, ...points[from + 1]!]);
  });
  // From zero, which has a line.
  const zero = places(element.querySelector('.zero')!, 'y1')[0]!;
  expect((zero - points[0]![1]!) / (zero - points[2]![1]!)).toBeCloseTo(40 / 90);
});

test.each([
  ['0', [0, 0], 'above'],
  ['negative', [-5, -10], 'below'],
])('if all values are %s, zero is the top line, and every number shows', async (_, values, side) => {
  const element = await show({ labels: ['A', 'B'], series: [{ name: 'S', values }] });
  expect(places(element.querySelector('.zero')!, 'y1')).toEqual([15]);
  for (const bar of all(element, '.plot rect')) {
    expect(places(bar, 'y')).toEqual([15]);
    expect(places(bar, 'height')[0]).not.toBeNaN();
  }
  expect(all(element, '.plot text').every((n) => n.getAttribute('dy')!.startsWith('-') === (side === 'above'))).toBe(true);
  expect(texts(element, '.plot text')).toHaveLength(2);
});

test('labels stand upright only if a word is wider than its column', async () => {
  const turned = async (labels: string[]) =>
    (await show({ labels, series: [{ name: 'S', values: labels.map(() => 1) }] })).querySelector('.turned') !== null;
  expect(await turned(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])).toBe(true);
  expect(await turned(['Dry goods', 'Fish', 'Meat', 'Fruits', 'Vegetables'])).toBe(true);
  expect(await turned(['2022', '2023', '2024', '2025'])).toBe(false);
  expect(await turned(['6 AM', '8 AM', '10 AM', '12 noon', '2 PM', '4 PM', '6 PM'])).toBe(false);
  expect(await turned(['San Isidro', 'San Jose', 'Santa Ana', 'Santo Niño'])).toBe(false);
});

test('slices have their true angles, from 12 o\'clock and clockwise, with name and number beside their middle', async () => {
  const element = await show(blood);
  const degrees = (x: number, y: number) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
  const slices = all(element, 'path').map((path) => {
    const [, x1, y1, large, x2, y2] = /^M 0 0 L (\S+) (\S+) A 4 4 0 ([01]) 1 (\S+) (\S+) Z$/.exec(path.getAttribute('d')!)!.map(Number) as
      [number, number, number, number, number, number];
    return { from: degrees(x1, y1), to: degrees(x2, y2) || 360, large };
  });
  expect(slices.map(({ from, to }) => Math.round(((to - from + 360) % 360) * 10) / 10)).toEqual([162, 90, 86.4, 21.6]);
  slices.slice(1).forEach(({ from }, i) => expect(from).toBeCloseTo(slices[i]!.to, 1));
  expect(slices[0]!.from).toBeCloseTo(0);
  const labels = all(element, '.label') as HTMLElement[];
  expect(labels.map((label) => label.innerHTML.replace(/<br[^>]*>/, ' '))).toEqual(['O 45%', 'B 25%', 'A 24%', 'AB 6%']);
  [81, 207, 295.2, 349.2].forEach((angle, i) => {
    const [sin, cos] = ['--sin', '--cos'].map((name) => Number(labels[i]!.style.getPropertyValue(name))) as [number, number];
    expect(degrees(sin, -cos)).toBeCloseTo(angle);
  });
});

test('a slice of more than half is drawn the long way around', async () => {
  const element = await show({ ...blood, labels: ['Yes', 'No'], series: [{ name: 'S', values: [135, 45] }], unit: 'households' });
  expect(all(element, 'path').map((path) => path.getAttribute('d')!.split(' ')[10])).toEqual(['1', '0']);
  expect(all(element, '.label').map((label) => label.innerHTML.replace(/<br[^>]*>/, ' '))).toEqual(['Yes 135', 'No 45']);
});

test.each([
  ['bars', {}, 'Bar chart in numbers: Change (%)', ['Year', 'Members'], [['2022', '20%'], ['2023', '10%'], ['2024', 'minus 25%'], ['2025', '0%']]],
  ['two series', fees, 'Bar chart in numbers: Fees (thousand pesos)', ['Section', 'Target', 'Actual'], [['Fish', '120', '108'], ['Vegetables', '40', '54']]],
  ['lines', { ...prices, xLabel: 'Month' }, 'Line chart in numbers: Change (%)', ['Month', 'Rice', 'Noodles'],
    [['January', '40', '80'], ['May', '60', '60'], ['June', '90', '45']]],
  ['a pie', { ...blood, xLabel: 'Type' }, 'Pie chart in numbers: Share of the donors', ['Type', 'Share'],
    [['O', '45%'], ['B', '25%'], ['A', '24%'], ['AB', '6%']]],
])('a screen reader gets %s as one table with every value, and nothing of the drawing', async (_, change, caption, columns, rows) => {
  const element = await show(change);
  expect(texts(element, 'table caption')).toEqual([caption]);
  expect(texts(element, 'thead th')).toEqual(columns);
  expect(all(element, 'tbody tr').map((row) => texts(row, 'th, td'))).toEqual(rows);
  expect(element.querySelector('table')!.closest('[aria-hidden]')).toBeNull();
  expect(element.querySelector('table')!.closest('.visually-hidden')).not.toBeNull();
  // Without what is hidden from it, only the caption and the table are left.
  const drawing = all(element, '[aria-hidden=true]');
  expect(drawing).toHaveLength(1);
  drawing[0]!.remove();
  expect(all(element, 'svg, .label, .labels')).toEqual([]);
  element.querySelector('table')!.remove();
  expect(element.textContent!.trim()).toBe(members.caption);
});
