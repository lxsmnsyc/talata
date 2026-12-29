import { HtmlRenderer, Parser } from 'commonmark';
import { describe, expect, it } from 'vitest';
import { createRandom } from './fuzz/random';
import { parseTalata, specExamples, specText, toHtmlString } from './parsers';

// Emphasis against commonmark.js, the spec's own implementation. The other
// suites compare trees with micromark, patched to use whole run lengths in the
// rule of 3 (see patches/). This one does not depend on micromark at all.

const parser = new Parser();
const renderer = new HtmlRenderer();

function renderReference(markdown: string): string {
  return renderer.render(parser.parse(markdown)).trim();
}

function renderTalata(markdown: string): string {
  return toHtmlString(parseTalata(markdown, false)).trim();
}

// https://github.com/lxsmnsyc/talata/issues/42
const cases: [markdown: string, html: string][] = [
  ['3*4=*12**', '<p>3*4=<em>12</em>*</p>'],
  ['3_4=_12__', '<p>3_4=<em>12</em>_</p>'],
  ['.*.*a**', '<p>.*.<em>a</em>*</p>'],
  ['**a*.*.', '<p>*<em>a</em>.*.</p>'],
  ['*a***a*', '<p><em>a</em>*<em>a</em></p>'],
];

describe('rule of 3 with runs that lost markers', () => {
  for (const [markdown, html] of cases) {
    it(JSON.stringify(markdown), () => {
      expect(renderTalata(markdown)).toBe(html);
      expect(renderReference(markdown)).toBe(html);
    });
  }
});

describe('supplementary characters next to emphasis markers', () => {
  for (const text of ['a**a𝜵**a', 'a**𝜵a**a', 'a**𐬻a**a', 'a**a𐬻**a']) {
    it(text, () => {
      expect(renderTalata(text)).toBe(`<p>${text}</p>`);
    });
  }

  it('treats a supplementary letter like a letter', () => {
    expect(renderTalata('a**𐐀**a')).toBe('<p>a<strong>𐐀</strong>a</p>');
  });
});

describe('spec examples', () => {
  for (const example of specExamples) {
    if (example.section !== 'Emphasis and strong emphasis') {
      continue;
    }
    it(`example ${example.number}`, () => {
      expect(renderTalata(specText(example.markdown))).toBe(
        // hast-util-to-html leaves quotes in text as they are.
        specText(example.html).trim().replaceAll('&quot;', '"'),
      );
    });
  }
});

describe('against commonmark.js', () => {
  it('every text of 3 to 7 characters that starts and ends inline', () => {
    const alphabet = ['*', '_', 'a', '.', ' '];
    const wrong: string[] = [];
    let compared = 0;
    let texts = [''];
    for (let length = 1; length <= 7; length++) {
      const longer: string[] = [];
      for (const text of texts) {
        for (const character of alphabet) {
          longer.push(text + character);
        }
      }
      texts = longer;
      for (const text of texts) {
        // Lists, thematic breaks and trimmed text are not about emphasis.
        if (length < 3 || text.trim() !== text || /^\* |^[*_ ]+$/.test(text)) {
          continue;
        }
        compared++;
        if (renderTalata(text) !== renderReference(text)) {
          wrong.push(text);
        }
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect(compared).toBeGreaterThan(50_000);
  });

  it('random texts with longer runs', () => {
    const random = createRandom(42);
    const between = ['a', 'b', '=', '.', ' ', '(', 'é', '「', '\n'];
    const wrong: string[] = [];
    for (let i = 0; i < 20_000; i++) {
      let text = 'x';
      const runs = 2 + random.int(8);
      for (let run = 0; run < runs; run++) {
        text += random.pick(['*', '_']).repeat(1 + random.int(6)) + random.pick(between);
        text += random.chance(0.5) ? 'a' : '';
      }
      text = `${text}x`.replaceAll(/ *\n */g, '\na');
      if (renderTalata(text) !== renderReference(text)) {
        wrong.push(text);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});
