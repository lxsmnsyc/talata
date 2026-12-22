import { defineConfig } from 'vitest/config';

// Files that compare parse times at two sizes (see test/timing.ts).
const timing = [
  'test/directive-growth.test.ts',
  'test/frontmatter.test.ts',
  'test/layers-contract.test.ts',
  'test/layers-core.test.ts',
  'test/mdx-acorn.test.ts',
  'test/mdx-estree.test.ts',
  'test/mdx-growth.test.ts',
  'test/mdx-reread.test.ts',
  'test/mdx.test.ts',
];

export default defineConfig({
  // Turns on the work counters (`workSteps`) that tsdown strips from the build.
  define: { __TALATA_TEST__: 'true' },
  test: {
    // The machine is often shared with other work; 5 s is too tight for the
    // reference parser on large inputs under load.
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['test/**/*.test.ts'], exclude: timing },
      },
      {
        // After the others and one file at a time: a core that other test
        // files keep busy makes the ratios wrong.
        extends: true,
        test: {
          name: 'timing',
          include: timing,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
