// Differential fuzzer: random Markdown through talata and the reference parser.
//
// Usage, from packages/talata:
//   pnpm fuzz --count 100000 [--seed N] [--start I] [--no-gfm] [--all]
//             [--max-failures K] [--shrink-ms MS] [--no-save] [--no-corpus]
//             [--timeout-ms MS] [--acorn] [--cjk] [--no-extensions]
//
// --seed       run seed (default: random, printed). Document I of seed S is the
//              same every time, so `--seed S --start I --count 1` replays it.
// --all        compare every feature, not only the ones talata supports now.
// --no-save    do not write minimized failures to test/fuzz/fixtures.
// --acorn      MDX with acorn on both sides (`mdx({ acorn })` and
//              micromark-extension-mdxjs).
// --cjk        add the CJK-friendly extension.
// --no-extensions
//              core Markdown only. MDX, on by default, turns off HTML, indented
//              code and autolinks, so only this mode compares those. With --cjk,
//              the CJK-friendly extension is the only one on.
// --timeout-ms time limit per document (default 5000). Each document runs in a
//              worker thread; a reference parse past the limit is skipped as
//              "reference timed out", a talata parse past it is a failure.
//
// Exit code 0 when no difference was found, 1 on a difference or a throw,
// 2 on bad arguments. Needs a Node version that strips TypeScript types.
/* oxlint-disable no-console */
import { mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// The sources import each other without file extensions, like the bundler
// does. This hook lets Node find the .ts files.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (!specifier.startsWith('.')) {
        throw error;
      }
      for (const suffix of ['.ts', '/index.ts']) {
        try {
          return nextResolve(specifier + suffix, context);
        } catch {
          // Try the next suffix.
        }
      }
      throw error;
    }
  },
});

function readNumber(args: string[], name: string, fallback: number): number {
  const at = args.indexOf(name);
  if (at === -1) {
    return fallback;
  }
  const value = Number(args[at + 1]);
  if (!Number.isInteger(value) || value < 0) {
    console.error(`${name} needs a non-negative integer`);
    process.exit(2);
  }
  return value;
}

const args = process.argv.slice(2);
const known = new Set([
  '--count',
  '--seed',
  '--start',
  '--max-failures',
  '--shrink-ms',
  '--no-gfm',
  '--all',
  '--no-save',
  '--no-corpus',
  '--timeout-ms',
  '--acorn',
  '--cjk',
  '--no-extensions',
]);
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg.startsWith('--') && !known.has(arg)) {
    console.error(`unknown option ${arg}`);
    process.exit(2);
  }
}

// Read by test/parsers.ts, here and in the workers.
if (args.includes('--acorn')) {
  process.env.TALATA_FUZZ_ACORN = '1';
}
if (args.includes('--cjk')) {
  process.env.TALATA_FUZZ_CJK = '1';
}

// The sources guard their test counters with this flag, which the bundler
// and vitest define.
Object.assign(globalThis, { __TALATA_TEST__: false });

const base = import.meta.url;
// Loaded here, after the hook above is in place.
const { supported, allFeatures, withExtensions } = await import('./features');
const { hashText } = await import('./random');
const { runFuzz } = await import('./run');
const { createTimedCheck } = await import('./timed-check');

const count = readNumber(args, '--count', 10000);
const seed = readNumber(args, '--seed', Math.floor(Math.random() * 0xffffffff));
const start = readNumber(args, '--start', 0);
const maxFailures = readNumber(args, '--max-failures', 3);
const shrinkBudget = readNumber(args, '--shrink-ms', 5000);
const timeout = readNumber(args, '--timeout-ms', 5000);
if (timeout < 1) {
  console.error('--timeout-ms needs a positive integer');
  process.exit(2);
}
const gfm = !args.includes('--no-gfm');
const cjk = args.includes('--cjk');
const noExtensions = args.includes('--no-extensions');
let features = args.includes('--all') ? allFeatures() : supported;
if (noExtensions) {
  features = withExtensions(cjk ? ['cjkFriendly'] : []);
}

console.log(
  `fuzz: ${count} documents, seed ${seed}, start ${start}, gfm ${gfm}${args.includes('--all') ? ', all features' : ''}, extensions ${features.extensions.join(' ') || 'none'}`,
);
const began = Date.now();
const timed = createTimedCheck(timeout);
const report = runFuzz({
  check: timed.check,
  count,
  seed,
  start,
  gfm,
  features,
  maxFailures,
  shrinkBudget,
  corpus: !args.includes('--no-corpus'),
  onProgress: (done: number) => {
    console.error(`  ${done} documents`);
  },
});

// Every option that changes generation or comparison, for the replay line.
const all = args.includes('--all');
const corpus = !args.includes('--no-corpus');
const flags =
  `${gfm ? '' : ' --no-gfm'}${all ? ' --all' : ''}${corpus ? '' : ' --no-corpus'}` +
  (args.includes('--acorn') ? ' --acorn' : '') +
  (cjk ? ' --cjk' : '') +
  (noExtensions ? ' --no-extensions' : '') +
  (timeout === 5000 ? '' : ` --timeout-ms ${timeout}`);

for (const failure of report.reported) {
  console.log(`\nfailure at document ${failure.index} (${failure.kind})`);
  console.log(`  input: ${JSON.stringify(failure.minimized)}`);
  console.log(`  ${failure.message.split('\n').join('\n  ')}`);
  console.log(`  replay: --seed ${seed} --start ${failure.index} --count 1${flags}`);
  // The fixtures replay without acorn: failures with it go in test/mdx-acorn.test.ts.
  if (!args.includes('--no-save') && !args.includes('--acorn')) {
    const dir = new URL('./fixtures/', base);
    mkdirSync(dir, { recursive: true });
    const name = `${hashText(failure.minimized)}${gfm ? '' : '-nogfm'}${all ? '-all' : ''}.json`;
    const body = {
      input: failure.minimized,
      gfm,
      all,
      extensions: features.extensions,
      kind: failure.kind,
      seed,
      index: failure.index,
    };
    writeFileSync(new URL(name, dir), `${JSON.stringify(body, null, 2)}\n`);
    console.log(`  saved: test/fuzz/fixtures/${name}`);
  }
}

timed.close();

for (const skip of report.skippedAt) {
  console.log(
    `skipped document ${skip.index} (${skip.reason}): --seed ${seed} --start ${skip.index} --count 1${flags}`,
  );
}

const skipped: string[] = [];
for (const reason of Object.keys(report.skipReasons)) {
  skipped.push(`${reason} ${report.skipReasons[reason]}`);
}
console.log(
  `\n${report.documents} documents, ${report.compared} compared, ${report.skipped} skipped` +
    `${skipped.length > 0 ? ` (${skipped.join(', ')})` : ''}, ${report.failures} failures,` +
    ` ${((Date.now() - began) / 1000).toFixed(1)} s`,
);
process.exit(report.failures > 0 ? 1 : 0);
