// A module may use the core and itself, never another module (SPEC section 8). So any module can be left out.
import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

/** A module is a folder with one of these names in `moduleHomes`. The same name in two of them is one module. */
const modules = ['rewards', 'lessons', 'figures', 'charts', 'picking', 'today', 'progress', 'path', 'mock'];
const moduleHomes = ['api/_lib', 'shared', 'web/src/app'];
/** Files directly in these folders are core. */
const coreFolders = ['api', 'web/src', ...moduleHomes];
/** Everything below these is core: the player, the notebook and the question component. */
const coreTrees = ['web/src/app/practice', 'web/src/app/mistakes', 'web/src/app/question'];
/** The only core files that may name a module, one line for each. */
const registries = ['api/_lib/app.ts', 'web/src/app/app.routes.ts', 'web/src/app/app.config.ts', 'web/src/app/question/formats.ts'];

/** The module of a file, 'core', or null if its folder is on no list. */
function ownerOf(path: string): string | null {
  if (path.startsWith('web/src/lessons/')) return 'lessons';
  if (coreFolders.includes(posix.dirname(path)) || coreTrees.some((tree) => path.startsWith(`${tree}/`))) return 'core';
  return modules.find((name) => moduleHomes.some((home) => path.startsWith(`${home}/${name}/`))) ?? null;
}

interface Source {
  path: string;
  code: string;
}

/** What breaks the rule, such as `a.ts -> b.ts`. */
function problemsIn(files: Source[]): string[] {
  const paths = new Set(files.map((file) => file.path));
  return files.flatMap(({ path, code }) => {
    const owner = ownerOf(path);
    if (!owner) return [`${path}: put its folder on a list in modules.test.ts`];
    if (registries.includes(path)) return [];
    // The compiler's own reader finds every form of import, and none in comments or texts.
    const targets = ts.preProcessFile(code).importedFiles.map(({ fileName }) => fileName).filter((name) => name.startsWith('.'));
    return targets.flatMap((name) => {
      const plain = posix.join(posix.dirname(path), name).replace(/\/$/, '').replace(/\.[jt]s$/, '');
      const target = [`${plain}.ts`, `${plain}/index.ts`].find((file) => paths.has(file)) ?? `${plain}.ts`;
      const used = ownerOf(target);
      return used === null || used === 'core' || used === owner ? [] : [`${path} -> ${target}`];
    });
  });
}

test('no module uses another, and the core uses none', () => {
  const files = ['api', 'shared', 'web/src'].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .map((file) => posix.join(folder, file.replaceAll('\\', '/')))
      .map((path) => ({ path, code: readFileSync(path, 'utf8') })),
  );
  const paths = files.map((file) => file.path);
  for (const path of [...registries, 'shared/xp.ts', 'web/src/main.ts', 'web/src/app/practice/answers.spec.ts'])
    expect(paths).toContain(path);
  expect(problemsIn(files)).toEqual([]);
});

describe('that test', () => {
  const target = { path: 'web/src/app/rewards/level.ts', code: '' };

  test.each([
    `import { level } from '../rewards/level';`,
    `import level, { type Level } from "../rewards/level.js";`,
    `import {\n  level,\n  streak,\n} from '../rewards/level.ts';`,
    `import * as rewards from '../rewards/level';`,
    `import type { Level } from '../rewards/level';`,
    `import '../rewards/level';`,
    `export { level } from '../rewards/level';`,
    `export * from '../rewards/level';`,
    `export type { Level } from '../rewards/level';`,
    `const lazy = () => import('../rewards/level').then((m) => m.level);`,
    `const lazy = () =>\n  import(\n    '../rewards/level'\n  );`,
    `let level: import('../rewards/level').Level;`,
  ])('finds a module in a module: %s', (code) => {
    const path = 'web/src/app/lessons/player.ts';
    expect(problemsIn([target, { path, code }])).toEqual([`${path} -> ${target.path}`]);
  });

  test.each([
    ['api/_lib/mock/grade.ts', '../rewards/pay.js', 'api/_lib/rewards/pay.ts'],
    ['api/_lib/mock/grade.db.test.ts', '../rewards/pay.js', 'api/_lib/rewards/pay.ts'],
    ['web/src/app/path/path.ts', '../../../../shared/rewards/level', 'shared/rewards/level.ts'],
    ['web/src/app/path/path.ts', '../../lessons/logic/if-then', 'web/src/lessons/logic/if-then.ts'],
    ['web/src/lessons/logic/if-then.ts', '../../app/figures/figure', 'web/src/app/figures/figure.ts'],
    ['web/src/app/path/path.ts', '../rewards', 'web/src/app/rewards/index.ts'],
    // The core, which must work without any module.
    ['api/_lib/answers.ts', './rewards/pay.js', 'api/_lib/rewards/pay.ts'],
    ['web/src/app/today.ts', './today/chest', 'web/src/app/today/chest.ts'],
    ['web/src/app/practice/player.spec.ts', '../rewards/level', 'web/src/app/rewards/level.ts'],
    ['web/src/app/question/question.ts', '../charts/chart', 'web/src/app/charts/chart.ts'],
    ['web/src/main.ts', './lessons/logic/if-then', 'web/src/lessons/logic/if-then.ts'],
    ['shared/quiz.ts', './mock/rules.js', 'shared/mock/rules.ts'],
  ])('finds %s using %s', (path, name, found) => {
    expect(problemsIn([{ path, code: `import { x } from '${name}';` }, { path: found, code: '' }])).toEqual([`${path} -> ${found}`]);
  });

  test.each([
    ['web/src/app/today/chest.ts', '../today'], // the core file today.ts, not the module
    ['web/src/app/rewards/level.ts', '../moments'],
    ['web/src/app/rewards/level.ts', '../practice/problem'],
    ['web/src/app/rewards/level.ts', './streak'],
    ['web/src/app/rewards/level.ts', '../../../../shared/rewards/level'],
    ['web/src/app/lessons/player.ts', '../../lessons/logic/if-then'],
    ['web/src/app/rewards/level.ts', '@angular/core'],
    ['api/_lib/rewards/routes.ts', '../app.js'],
    ['api/_lib/app.ts', './rewards/routes.js'],
    ['web/src/app/app.routes.ts', './rewards/screens'],
    ['web/src/app/app.config.ts', './rewards/providers'],
    ['web/src/app/question/formats.ts', '../figures/figure'],
  ])('allows %s using %s', (path, name) => {
    const today = { path: 'web/src/app/today.ts', code: '' };
    expect(problemsIn([today, { path, code: `import { x } from '${name}';` }])).toEqual([]);
  });

  test('allows an import in a comment or a text', () => {
    const code = `// import '../rewards/level';\nconst text = "import '../rewards/level'";`;
    expect(problemsIn([target, { path: 'web/src/app/lessons/player.ts', code }])).toEqual([]);
  });

  test.each(['web/src/app/shop/shop.ts', 'web/src/shop/shop.ts', 'api/_lib/shop/shop.ts', 'api/rewards/pay.ts', 'shared/practice/rules.ts'])(
    'finds a folder that is on no list: %s',
    (path) => expect(problemsIn([{ path, code: '' }])).toEqual([`${path}: put its folder on a list in modules.test.ts`]),
  );
});
