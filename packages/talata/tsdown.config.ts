import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/unified.ts',
    'src/frontmatter.ts',
    'src/math.ts',
    'src/directive.ts',
    'src/mdx.ts',
    'src/cjk-friendly.ts',
  ],
  platform: 'neutral',
  target: 'es2020',
  dts: true,
  format: ['esm', 'cjs'],
  // Keep `exports.default` next to the named export, as the .d.cts says.
  cjsDefault: false,
  // Strips the `workSteps` test counters from the bundle.
  define: { __TALATA_TEST__: 'false' },
});
