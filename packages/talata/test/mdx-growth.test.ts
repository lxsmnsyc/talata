import { isDeepStrictEqual } from 'node:util';
import { describe, expect, test } from 'vitest';
import { createRandom, documentSeed } from './fuzz/random';
import type { Random } from './fuzz/random';
import { acorn, parseReference, parseTalata } from './parsers';
import type { ExtensionName, ExtensionOptions } from './parsers';
import { measureFastest, measureGrowth } from './timing';

// A flow construct that fails on a later line rewinds its flow layer and
// reads only its own lines again. Container directives in those lines are
// collected raw and parsed in a later pass, which never runs once the text
// before them throws. So failed constructs over directives grow linearly,
// as in the reference (`{a\n:::x\n}x\n` repeated grew about 15x per 4x size
// with the old re-read). The generator mixes such units with heads, quotes,
// lists, footnote definitions and lazy lines. `MDX_GROWTH_COUNT`,
// `MDX_GROWTH_SEED` and `MDX_GROWTH_LIMIT` set it.

const names: ExtensionName[] = ['directive', 'mdx'];
const all: ExtensionName[] = ['frontmatter', 'math', 'directive', 'mdx'];
const withAcorn: ExtensionOptions = { mdx: { acorn } };

/** Growth of failed constructs, in `unit` repeated `size` times (see timing.ts). */
function growth(unit: string, options: ExtensionOptions, runs: number): number {
  return measureGrowth(
    (size) => unit.repeat(size),
    (text) => {
      parseTalata(text, false, names, options);
    },
    2000,
    8,
    runs,
  );
}

const heads = ['', 'a. ', '*a* ', '&amp; ', '[a] '];
const shapes: [first: string, rest: string][] = [
  ['', ''],
  ['> ', '> '],
  ['- ', '  '],
];

describe('failed constructs over directives', () => {
  for (const [first, rest] of shapes) {
    for (const head of heads) {
      const unit = first + head + '{a\n' + rest + ':::x\n' + rest + '}x\n';
      test(`grow linearly: ${JSON.stringify(unit)}`, { timeout: 60_000 }, () => {
        // Linear is 4, quadratic 16: a bound of 8 leaves room for load.
        expect(growth(unit, {}, 5), unit).toBeLessThan(8);
      });
    }
  }

  test('with acorn, grow linearly and stay below the reference', { timeout: 120_000 }, () => {
    // acorn stops at the first error, near the start of the code, so each `}`
    // costs little. The reference builds the code from its events at each
    // `}` and is quadratic here.
    const unit = '{a\n:::x\n}x\n';
    const medium = unit.repeat(500);
    expect(parseTalata(medium, false, names, withAcorn)).toEqual(
      parseReference(medium, false, names, withAcorn),
    );
    expect(growth(unit, withAcorn, 3)).toBeLessThan(8);
    const reference = measureFastest(() => {
      parseReference(medium, false, names, withAcorn);
    }, 2);
    const talata = measureFastest(() => {
      parseTalata(medium, false, names, withAcorn);
    }, 3);
    expect(talata).toBeLessThan(reference);
  });

  test('match the reference at small sizes', () => {
    for (const [first, rest] of shapes) {
      for (const head of heads) {
        const input = (first + head + '{a\n' + rest + ':::x\n' + rest + '}x\n').repeat(3);
        for (const options of [{}, withAcorn]) {
          for (const gfm of [false, true]) {
            expect(parseTalata(input, gfm, names, options), JSON.stringify(input)).toEqual(
              parseReference(input, gfm, names, options),
            );
          }
        }
      }
    }
  });
});

describe('generated documents with failed constructs', () => {
  const prefixes: [string, string][] = [
    ['', ''],
    ['', ''],
    ['> ', '> '],
    ['>', '>'],
    ['- ', '  '],
    ['1. ', '   '],
    ['> - ', '>   '],
    ['- > ', '  > '],
    ['[^a]: ', '    '],
  ];
  const unitHeads = [
    '',
    '',
    '',
    'a. ',
    '*a* ',
    '&amp; ',
    '[a] ',
    '`a` ',
    '\\* ',
    '[a](b) ',
    'a-b ',
  ];
  const opens = ['{a', '{', '<a', '<a b="', '<a b={', '{`', '<a>{'];
  const middles = [
    ':::x',
    ':::x',
    ':::y[<]',
    ':::',
    '<d',
    '{',
    '}',
    'b',
    '',
    '[a]: b',
    '|a|',
    '-|-',
    '# h',
    '```',
    '$$',
    '- c',
    '> d',
  ];
  const closes = ['}x', '}x', '/>x', '"/>x', '}>x', '}', '/>', 'x', '}{', '} '];
  const tails = ['', 'y', ':', '>', '  ', '\t', '}x', ':::'];

  function generate(random: Random): string {
    const lines: string[] = [];
    if (random.chance(0.2)) {
      lines.push(random.pick(['[a]:', 'p', '[a]: b', '<b/>', '{c}']));
    }
    for (let unit = 1 + random.int(4); unit > 0; unit--) {
      const [first, rest] = random.pick(prefixes);
      lines.push(first + random.pick(unitHeads) + random.pick(opens));
      for (let i = random.int(4); i > 0; i--) {
        // Now and then a lazy line: the prefix cut.
        const prefix = random.chance(0.1) ? rest.slice(0, random.int(rest.length + 1)) : rest;
        lines.push(prefix + random.pick(middles));
      }
      lines.push(rest + random.pick(closes));
      if (random.chance(0.2)) {
        lines.push('');
      }
    }
    if (random.chance(0.5)) {
      lines.push(random.pick(tails));
    }
    return lines.join('\n') + (random.chance(0.6) ? '\n' : '');
  }

  const count = Number(process.env.MDX_GROWTH_COUNT ?? 3000);
  const seed = Number(process.env.MDX_GROWTH_SEED ?? 20261124);
  const limit = Number(process.env.MDX_GROWTH_LIMIT ?? 20);

  test(`match the reference (${count}, seed ${seed})`, { timeout: 0 }, () => {
    const failures: string[] = [];
    for (let i = 0; i < count && failures.length < limit; i++) {
      const random = createRandom(documentSeed(seed, i));
      const input = generate(random);
      const gfm = random.chance(0.5);
      const options = random.chance(0.5) ? withAcorn : {};
      const list = random.chance(0.8) ? names : all;
      if (
        !isDeepStrictEqual(
          parseTalata(input, gfm, list, options),
          parseReference(input, gfm, list, options),
        )
      ) {
        failures.push(
          `${i} ${JSON.stringify(input)}${gfm ? ' gfm' : ''}${options === withAcorn ? ' acorn' : ''}${list === all ? ' all' : ''}`,
        );
      }
    }
    expect(failures).toEqual([]);
  });
});
