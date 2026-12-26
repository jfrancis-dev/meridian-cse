import type { Step } from '../../app/lessons/step-kinds';

/** The facts are from Republic Act No. 9003, and No. 11898 where it is named. The comment above a step says where. */
export const whatNext: readonly Step[] = [
  // Sections 22(b), 3(f), 3(z) and 3(pp)
  {
    kind: 'sorter',
    prompt: 'RA 9003 names four kinds of containers. Where does each of these go?',
    item: 'Waste',
    buckets: ['Compostable', 'Recyclable', 'Non-recyclable', 'Special waste'],
    items: [
      { text: 'A clean glass bottle', bucket: 1, feedback: 'Glass is on the law’s list of recyclable materials, and the bottle is clean. So it can be put to good use again.' },
      { text: 'Leftover rice', bucket: 0, feedback: 'Rice is organic matter. Bacteria and fungi can break it down into compost.' },
      { text: 'A plastic wrapper full of sauce', bucket: 2, feedback: 'Recyclable material must be free from contamination, and this is not. It is not organic matter for compost either.' },
      { text: 'A clean newspaper', bucket: 1, feedback: 'Newspaper is on the law’s list too, and this one is clean.' },
      { text: 'A dead household battery', bucket: 3, feedback: 'The law names household batteries as hazardous household waste. So they are handled apart from other waste.' },
    ],
  },
  // Sections 22(b), 3(f), 3(g), 3(z) and 3(pp)
  {
    kind: 'rule',
    text: 'Ask what can happen to it next. Can it break down into compost? Is it clean enough to be used again or made into something new? Is it special waste, like paint, batteries or broken radios? The rest is non-recyclable.',
  },
  // Sections 10, 3(g) and 3(pp)
  {
    kind: 'scenario',
    prompt: 'Who must collect it? Under Section 10 of RA 9003, that depends on the kind of waste.',
    facts: [
      { name: 'Waste', text: 'Leftover food for compost' },
      { name: 'Place', text: 'The gate of a house' },
    ],
    asks: [
      {
        question: 'Who is responsible for collecting it?',
        choices: [
          { text: 'The barangay', right: true, feedback: 'The barangay collects waste that is biodegradable, compostable or reusable.' },
          { text: 'The city or municipality', right: false, feedback: 'It collects special waste and what can’t be recycled. Is food for compost one of these?' },
        ],
      },
      {
        question: 'Now it is a broken TV set. Who is responsible for collecting it?',
        change: { fact: 0, text: 'A broken TV set' },
        choices: [
          { text: 'The barangay', right: false, feedback: 'It collects compostable and reusable waste. The law counts a broken TV set as another kind.' },
          { text: 'The city or municipality', right: true, feedback: 'The law counts a broken TV set as special waste, and the city or municipality collects that.' },
        ],
      },
    ],
  },
  // Section 3(nn), (ee), (bb) and (jj)
  {
    kind: 'rule',
    text: 'Know the words. “Source reduction” means less waste from the start. “Re-use” means using a thing again without changing it. “Recycling” makes waste into something useful. “Segregation at source” means sorting where the waste begins.',
  },
  // Sections 32 and 48(3); large companies: RA 11898, Section 6 (new Sections 44-B, 44-D and 44-F)
  {
    kind: 'rule',
    text: 'Every barangay or cluster of barangays must have a Materials Recovery Facility, which sorts, composts and recycles. Open burning of solid waste is banned. Large companies must also have programs to recover their plastic packaging waste.',
  },
  { kind: 'practice', skill: 'environment-waste', count: 3 },
  // Sections 3(z), 3(g) and 3(pp)
  {
    kind: 'sorter',
    prompt: 'Careful: the material alone can mislead you. Where does each of these go?',
    item: 'Waste',
    buckets: ['Recyclable', 'Non-recyclable', 'Special waste'],
    items: [
      { text: 'An empty spray can', bucket: 2, feedback: 'It may be metal, like a tin can. But the law names spray canisters as special waste.' },
      { text: 'A clean, empty tin can', bucket: 0, feedback: 'Tin cans are on the law’s list of recyclable materials, and this one is clean.' },
      { text: 'A broken radio', bucket: 2, feedback: 'It has parts of metal and plastic. But the law counts broken radios as special waste.' },
      { text: 'A plastic cup full of old noodles', bucket: 1, feedback: 'With food in it, the plastic is not free from contamination. So it is not ready for recycling.' },
    ],
  },
  // Sections 22(b), 3(f), 3(g), 3(z) and 3(pp)
  {
    kind: 'recap',
    text: 'Don’t sort by the material alone. Ask what can happen next: compost, a new use, or special handling, as for batteries and broken radios. Dirty plastic is not ready for recycling. The rest is non-recyclable.',
    sources: [
      { title: 'Republic Act No. 9003 (House of Representatives copy)', url: 'https://docs.congress.hrep.online/legisdocs/ra_11/RA09003.pdf', locator: 'Sections 3, 10, 22(b), 32 and 48(3)' },
      { title: 'Republic Act No. 11898 (House of Representatives copy)', url: 'https://docs.congress.hrep.online/legisdocs/ra_18/RA11898.pdf', locator: 'Section 6' },
    ],
  },
];
