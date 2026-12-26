import type { Step } from '../../app/lessons/step-kinds';

export const drawIt: readonly Step[] = [
  {
    kind: 'venn',
    prompt: 'One fact promises a person. Tap every place in the drawing where that person can be.',
    facts: ['All guards are employees.', 'Some employees are union members.'],
    drawing: 'inside',
    circles: ['Employees', 'Guards', 'Union members'],
    someone: { text: 'An employee who is a union member.', in: [0, 2] },
    places: [
      'A guard here is not a union member. We look for someone who is.',
      'Every guard is an employee, so this person can be a guard.',
      'This employee is in the union and is not a guard. Both facts still hold.',
      'This union member is not an employee. We look for an employee.',
      'This employee is not a union member. We look for someone who is.',
    ],
    conclusions: [
      {
        text: 'Some guards are union members.',
        must: false,
        feedback: 'The person can be at place 3. Then both facts hold, even if no guard is in the union.',
      },
      {
        text: 'No guard is a union member.',
        must: false,
        feedback: 'The person can be at place 2. Then a guard is in the union.',
      },
      {
        text: 'Some union members are employees.',
        must: true,
        feedback: 'Places 2 and 3 are both inside Employees. So it holds wherever the person is.',
      },
    ],
  },
  {
    kind: 'rule',
    text: '“Some” means at least one, maybe all. An overlap only shows that someone can be there. Only a “some” fact promises a person. A conclusion must be true only if it holds in every case that fits the facts.',
  },
  {
    kind: 'venn',
    prompt: 'The same drawing, but another kind of fact. Tap every place where the person can be.',
    facts: ['All divers are swimmers.', 'Some divers are students.'],
    drawing: 'inside',
    circles: ['Swimmers', 'Divers', 'Students'],
    someone: { text: 'A diver who is a student.', in: [1, 2] },
    places: [
      'This diver is not a student. We look for one who is.',
      'Only here is someone both a diver and a student. This place is inside Swimmers too.',
      'This student swims, but is not a diver. The fact is about divers.',
      'This student is not a diver. Every diver is inside Swimmers.',
      'This swimmer is neither a diver nor a student.',
    ],
    conclusions: [
      {
        text: 'Some students are swimmers.',
        must: true,
        feedback: 'The person must be at place 2, inside Swimmers. So at least one student is a swimmer.',
      },
      {
        text: 'All students are swimmers.',
        must: false,
        feedback: 'Other students can be at place 4. One student does not tell you about all of them.',
      },
      {
        text: 'Some students are not divers.',
        must: false,
        feedback: 'The only student we know about is a diver. Maybe every student is.',
      },
    ],
  },
  {
    kind: 'rule',
    text: 'If only one place fits, look at what is true there. If two places fit, a conclusion about that person must hold in both. One case where it fails is enough to reject it.',
  },
  { kind: 'practice', skill: 'logic-syllogism', count: 3 },
  {
    kind: 'venn',
    prompt: 'Careful: the direction matters here. Find the place first, then test each conclusion.',
    facts: ['No beginner is a trainer.', 'Some trainers are volunteers.'],
    drawing: 'apart',
    circles: ['Beginners', 'Trainers', 'Volunteers'],
    someone: { text: 'A trainer who is a volunteer.', in: [1, 2] },
    places: [
      'This is a beginner, and no beginner is a trainer.',
      'This volunteer is a beginner, so not a trainer.',
      'This volunteer is not a trainer. We look for a trainer.',
      'Only here is someone both a trainer and a volunteer. This place is outside Beginners.',
      'This trainer is not a volunteer. We look for one who is.',
    ],
    conclusions: [
      {
        text: 'Some beginners are not volunteers.',
        must: false,
        feedback: 'We know only about a trainer. Every beginner could be a volunteer, at place 2.',
      },
      {
        text: 'Some volunteers are not beginners.',
        must: true,
        feedback: 'The person at place 4 is a volunteer and not a beginner. So there is at least one.',
      },
      {
        text: 'No volunteer is a beginner.',
        must: false,
        feedback: 'A volunteer can be at place 2. The facts keep beginners apart from trainers, not from volunteers.',
      },
    ],
  },
  {
    kind: 'recap',
    text: 'Draw the facts. Then look for a case where they hold and the conclusion fails. If you find one, the conclusion is not certain. If there is none, it must be true.',
  },
];
