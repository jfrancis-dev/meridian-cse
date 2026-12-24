import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['{shared,api}/**/*.test.ts'], exclude: ['**/*.db.test.ts'] } },
      { test: { name: 'db', include: ['api/**/*.db.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 } },
    ],
  },
});
