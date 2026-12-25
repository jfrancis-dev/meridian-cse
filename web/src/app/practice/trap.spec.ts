import { trapName } from './trap';

test.each([
  ['likely-not-proven', 'likely not proven'],
  ['treaty-rule-mix-up', 'treaty rule mix-up'],
  ['comelec-for-all', 'COMELEC for all'],
  ['marriage-to-a-filipino', 'marriage to a Filipino'],
  ['degree', 'degree'],
])('the trap %s reads "%s"', (trap, name) => expect(trapName(trap)).toBe(name));
