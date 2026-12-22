import { readFileSync, readdirSync } from 'node:fs';
import type { Root, RootContent } from 'mdast';
import { describe, expect, it } from 'vitest';
import { check } from './check';
import { parseReference, parseTalata } from '../parsers';
import type { ExtensionName } from '../parsers';
import { allFeatures, featureNames, supported, withExtensions } from './features';
import type { Features } from './features';
import { generateDocument } from './generate';
import { mutate } from './mutate';
import { createRandom } from './random';
import { documentAt, loadSeeds, runFuzz } from './run';
import shrink from './shrink';
import { createTimedCheck, referenceTimeout } from './timed-check';

interface Fixture {
  input: string;
  gfm: boolean;
  /** Extensions of the run that found it. Fixtures from before the CLI saved them have none. */
  extensions?: ExtensionName[];
}

function isFixture(value: unknown): value is Fixture {
  return (
    typeof value === 'object' &&
    value != null &&
    'input' in value &&
    typeof value.input === 'string' &&
    'gfm' in value &&
    typeof value.gfm === 'boolean'
  );
}

/** Adds the node types of `node` to `types`, with the forms of code and links that MDX turns off. */
function collectTypes(node: Root | RootContent, value: string, types: Set<string>): void {
  const first = value.charAt(node.position?.start.offset ?? 0);
  if (node.type === 'code') {
    types.add(first === '`' || first === '~' ? 'fenced code' : 'indented code');
  } else if (node.type === 'link' && first === '<') {
    types.add('autolink');
  } else {
    types.add(node.type);
  }
  if ('children' in node) {
    for (const child of node.children) {
      collectTypes(child, value, types);
    }
  }
}

// Minimized failures the fuzzer saved. Each one must pass once the bug is fixed.
function loadFixtures(): { name: string; fixture: Fixture }[] {
  const dir = new URL('./fixtures/', import.meta.url);
  const found: { name: string; fixture: Fixture }[] = [];
  for (const name of readdirSync(dir).toSorted()) {
    if (name.endsWith('.json')) {
      const parsed: unknown = JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
      if (isFixture(parsed)) {
        found.push({ name, fixture: parsed });
      }
    }
  }
  return found;
}

describe('fuzz fixtures', () => {
  const fixtures = loadFixtures();
  it('reads the fixtures folder', () => {
    expect(readdirSync(new URL('./fixtures/', import.meta.url))).toContain('.gitkeep');
  });
  for (const { name, fixture } of fixtures) {
    // Without a saved list, replay with every extension and with none. MDX
    // rejects some of these inputs, and then only the errors are compared.
    const lists =
      fixture.extensions === undefined ? [supported.extensions, []] : [fixture.extensions];
    for (const extensions of lists) {
      it(`${name} (${extensions.join(' ') || 'no extensions'})`, () => {
        const outcome = check(fixture.input, fixture.gfm, withExtensions(extensions));
        expect(outcome).toEqual({ kind: 'equal' });
      });
    }
  }
});

// MDX is among the supported extensions. It turns off HTML, indented code and
// autolinks, and rejects most generated documents, so the core and the
// CJK-friendly rules need runs of their own.
const smokeRuns: [name: string, features: Features, gfm: boolean][] = [
  ['every extension', supported, true],
  ['no extensions', withExtensions([]), true],
  ['no extensions, no gfm', withExtensions([]), false],
  ['cjkFriendly', withExtensions(['cjkFriendly']), true],
  ['cjkFriendly, no gfm', withExtensions(['cjkFriendly']), false],
];

describe('fuzz smoke run', () => {
  for (const [name, features, gfm] of smokeRuns) {
    it(`finds no difference in 1,000 documents: ${name}`, () => {
      const report = runFuzz({
        count: 1000,
        seed: 1,
        start: 0,
        gfm,
        features,
        maxFailures: 2,
        shrinkBudget: 2000,
        // Spec examples only, so the documents do not depend on the corpus download.
        corpus: false,
        // One pathological document can take the reference parser 600 ms.
        pathological: false,
      });
      expect(report.reported.map((failure) => failure.minimized)).toEqual([]);
      expect(report.failures).toBe(0);
      // Most documents must be compared, or the filter hides everything.
      expect(report.compared).toBeGreaterThan(report.documents / 2);
    }, 60000);
  }

  it('reaches every core construct without extensions', () => {
    const features = withExtensions([]);
    const seeds = loadSeeds(false);
    const counts: Record<string, number> = {};
    for (let index = 0; index < 1000; index++) {
      const value = documentAt(1, index, features, seeds, false);
      const types = new Set<string>();
      collectTypes(parseReference(value, true), value, types);
      for (const type of types) {
        counts[type] = (counts[type] ?? 0) + 1;
      }
    }
    for (const type of ['html', 'indented code', 'fenced code', 'autolink', 'emphasis', 'table']) {
      expect([type, (counts[type] ?? 0) >= 20]).toEqual([type, true]);
    }
  }, 60000);

  it('sees a changed value and a changed position', () => {
    const value = '# a\n\nb\n';
    const changed =
      (edit: (tree: Root) => void) =>
      (text: string, useGfm: boolean): Root => {
        const tree = structuredClone(parseTalata(text, useGfm));
        edit(tree);
        return tree;
      };
    expect(check(value, true, supported).kind).toBe('equal');
    const text = check(
      value,
      true,
      supported,
      changed((tree) => {
        const heading = tree.children[0];
        const leaf = heading.type === 'heading' ? heading.children[0] : undefined;
        if (leaf?.type === 'text') {
          leaf.value = 'x';
        }
      }),
    );
    expect(text.kind).toBe('diff');
    const position = check(
      value,
      true,
      supported,
      changed((tree) => {
        const end = tree.children[1].position?.end;
        if (end) {
          end.offset = 0;
        }
      }),
    );
    expect(position.kind).toBe('diff');
  });
});

describe('fuzz time limit', () => {
  it('skips a document the reference never finishes and goes on', () => {
    const timed = createTimedCheck(1000);
    try {
      expect(timed.check('# a\n', true, supported)).toEqual({ kind: 'equal' });
      // micromark with GFM loops on this input.
      expect(timed.check('[^n]: x\n\n![ \n^n]', true, supported)).toEqual({
        kind: 'skip',
        reason: referenceTimeout,
      });
      expect(timed.check('a *b*\n', false, supported)).toEqual({ kind: 'equal' });
    } finally {
      timed.close();
    }
  }, 60000);

  it('reports a comparison that throws as a failure, not a timeout', () => {
    const timed = createTimedCheck(30_000);
    try {
      // Both parsers finish; the tree is too deep for tree-diff's recursion.
      const outcome = timed.check(`${'>'.repeat(12000)} a\n`, true, supported);
      expect(outcome.kind === 'skip' ? outcome.reason : outcome.kind).not.toBe(referenceTimeout);
      expect(outcome.kind).not.toBe('skip');
      expect(timed.check('# a\n', true, supported)).toEqual({ kind: 'equal' });
    } finally {
      timed.close();
    }
  }, 60000);
});

describe('fuzz parts', () => {
  it('builds the same document from the same seed', () => {
    const a = generateDocument(createRandom(7), allFeatures());
    const b = generateDocument(createRandom(7), allFeatures());
    expect(a).toBe(b);
  });

  it('generates and mutates every feature without throwing', () => {
    const random = createRandom(3);
    let seen = '';
    for (let i = 0; i < 600; i++) {
      const doc = generateDocument(random, allFeatures());
      expect(typeof mutate(random, doc)).toBe('string');
      seen += doc;
    }
    const markers: Record<(typeof featureNames)[number], string> = {
      atx: '# ',
      thematicBreak: '***',
      setext: '===',
      code: '```',
      blockquote: '> ',
      list: '- ',
      html: '<div>',
      definition: ']:',
      inline: '**',
      strikethrough: '~~',
      table: ':--',
      footnote: '[^',
      taskList: '[x] ',
      autolinkLiteral: 'www.',
    };
    for (const feature of featureNames) {
      expect([feature, seen.includes(markers[feature])]).toEqual([feature, true]);
    }
  });

  it('shrinks to the smallest failing text', () => {
    const fails = (value: string): boolean => value.includes('#') && value.includes('x');
    const small = shrink('aaa\n# b\nccc x\nddd\n', fails, 2000);
    expect(small.length).toBe(2);
    expect(fails(small)).toBe(true);
  });
});
