import { HtmlRenderer, Parser } from 'commonmark';
import { describe, expect, it } from 'vitest';
import { createRandom } from './fuzz/random';
import { parseReference, parseTalata, toHtmlString } from './parsers';

// Cases where unpatched micromark differs from the CommonMark spec, checked
// against commonmark.js (see also spec-emphasis.test.ts). The patched
// reference (patches/) must agree too, or the differential suites and the
// fuzzer would report talata for following the spec.

const parser = new Parser();
const renderer = new HtmlRenderer();

/**
 * Removes what the two renderers write differently for the same tree, and two
 * quirks of commonmark.js: an empty paragraph where a definition was, and lost
 * whitespace on blank lines of code in a list item (markdown-it keeps it).
 */
function normalize(html: string): string {
  const parts = html
    .replaceAll(/&quot;|&#x22;/g, '"')
    .replaceAll(/&lt;|&#x3C;/g, '<')
    .replaceAll('&#x60;', '`')
    .replaceAll('&#x26;', '&amp;')
    .replaceAll('&gt;', '>')
    .split(/(<pre><code.*?<\/code><\/pre>)/s);
  let result = '';
  for (const [index, part] of parts.entries()) {
    if (index % 2 === 1) {
      // Code keeps its line endings. A block of one blank line has the same
      // tree as an empty one.
      result += part
        .replaceAll(/(?<=^|<code[^\n]*>)[ \t]+$/gm, '')
        .replace(/>\n<\/code>/, '></code>');
      continue;
    }
    result += part
      .replaceAll(' />', '>')
      .replaceAll(/[ \t]*\t[ \t]*(?=\n|<br>)/g, '')
      .replaceAll('<p></p>', '')
      .replaceAll(/<br>\n?<code> +/g, '<br><code>')
      .replaceAll(/\n+(?=<|$)|(?<=>|^)\n+/g, '')
      .replaceAll(/\n+/g, '\n');
  }
  return result.trim();
}

function renderOracle(markdown: string): string {
  return normalize(renderer.render(parser.parse(markdown)));
}

function renderTalata(markdown: string): string {
  return normalize(toHtmlString(parseTalata(markdown, false)));
}

const cases: Record<string, [markdown: string, html: string][]> = {
  'list starts are limited only when they interrupt a paragraph': [
    ['    x\n2. a', '<pre><code>x\n</code></pre><ol start="2"><li>a</li></ol>'],
    ['    x\n-', '<pre><code>x\n</code></pre><ul><li></li></ul>'],
    ['x\n>2.', '<p>x</p><blockquote><ol start="2"><li></li></ol></blockquote>'],
    ['x\n> 2. a', '<p>x</p><blockquote><ol start="2"><li>a</li></ol></blockquote>'],
    ['x\n- -', '<p>x</p><ul><li><ul><li></li></ul></li></ul>'],
    ['x\n- 2. a', '<p>x</p><ul><li><ol start="2"><li>a</li></ol></li></ul>'],
    ['x\n2. a', '<p>x\n2. a</p>'],
    ['x\n-\ny', '<h2>x</h2><p>y</p>'],
    ['x\n*', '<p>x\n*</p>'],
  ],
  'HTML of kind 7 continues a lazy paragraph': [
    ['>x\n<f>', '<blockquote><p>x<f></p></blockquote>'],
    ['- a\n<b>', '<ul><li>a<b></li></ul>'],
    ['> a\n<div>', '<blockquote><p>a</p></blockquote><div>'],
  ],
  'the start of a line is not part of a code span or an HTML tag': [
    ['` x\n `', '<p><code>x</code></p>'],
    ['`a\n   b`', '<p><code>a b</code></p>'],
    ['x <a\n     b>', '<p>x <a\nb></p>'],
  ],
  'indented code': [
    ['    x\n     ', '<pre><code>x\n</code></pre>'],
    ['    x\n      \n    y', '<pre><code>x\n\ny\n</code></pre>'],
    ['  1)\n\t2\n\tx', '<ol><li></li></ol><pre><code>2\nx\n</code></pre>'],
    [
      '>     a\n    b',
      '<blockquote><pre><code>a\n</code></pre></blockquote><pre><code>b\n</code></pre>',
    ],
  ],
  'blank lines at the end of unclosed fenced code': [
    ['- ~~~\n  a\n\nb', '<ul><li><pre><code>a\n\n</code></pre></li></ul><p>b</p>'],
    ['> ~~~\n> a\n>', '<blockquote><pre><code>a\n\n</code></pre></blockquote>'],
    ['> ~~~\n> a\n- b', '<blockquote><pre><code>a\n</code></pre></blockquote><ul><li>b</li></ul>'],
    ['~~~\na\n', '<pre><code>a\n</code></pre>'],
  ],
  'titles in parentheses': [
    ['[a](u (b(c))', '<p>[a](u (b(c))</p>'],
    [String.raw`[a](u (b\(c))`, '<p><a href="u" title="b(c">a</a></p>'],
    ['[a]: u (b(c)\n\n[a]', '<p>[a]: u (b(c)</p><p>[a]</p>'],
    [String.raw`[a]: u (b\(c)` + '\n\n[a]', '<p><a href="u" title="b(c">a</a></p>'],
  ],
  'shortcut references before a bracket that is not a label': [
    ['[a][\n\n[a]: u', '<p><a href="u">a</a>[</p>'],
    ['[a][b\n\n[a]: u', '<p><a href="u">a</a>[b</p>'],
    ['[a][b]\n\n[a]: u', '<p>[a][b]</p>'],
    ['[a][ ]\n\n[a]: u', '<p>[a][ ]</p>'],
  ],
  'hard breaks after a tab': [
    ['x\t  \ny', '<p>x<br>y</p>'],
    ['x  \t\ny', '<p>x\ny</p>'],
    ['x\t \ny', '<p>x\ny</p>'],
  ],
  'emphasis runs before NUL': [
    ['**\0a*', '<p>*<em>\uFFFDa</em></p>'],
    ['___\0a_', '<p>__<em>\uFFFDa</em></p>'],
  ],
  'emails with an exclamation mark': [
    ['<!@c>', '<p><a href="mailto:!@c">!@c</a></p>'],
    ['<a!b@c>', '<p><a href="mailto:a!b@c">a!b@c</a></p>'],
  ],
  'loose lists in block quotes': [
    ['>- x\n>\n>', '<blockquote><ul><li>x</li></ul></blockquote>'],
    ['>- x\n>\n>- y', '<blockquote><ul><li><p>x</p></li><li><p>y</p></li></ul></blockquote>'],
    ['> - - a\n>\n>   b', '<blockquote><ul><li><ul><li>a</li></ul><p>b</p></li></ul></blockquote>'],
    [
      '> - - a\n>\n> - d',
      '<blockquote><ul><li><ul><li>a</li></ul></li><li><p>d</p></li></ul></blockquote>',
    ],
  ],
};

for (const [name, inputs] of Object.entries(cases)) {
  describe(name, () => {
    for (const [markdown, html] of inputs) {
      it(JSON.stringify(markdown), () => {
        expect(renderTalata(markdown)).toBe(html);
        expect(renderOracle(markdown)).toBe(html);
        expect(parseTalata(markdown, false)).toEqual(parseReference(markdown, false));
      });
    }
  });
}

describe('against commonmark.js', () => {
  it('every combination of three container lines', () => {
    const first = [
      '- a',
      '-',
      '- - a',
      '- -',
      '> - a',
      '> - - a',
      '> -',
      '> - > a',
      '- > a',
      '- > - a',
      '1. # a',
      '- ```',
      '> - ```',
      '> > - a',
      '- [a]: b',
      '    a',
      'a',
      '> a',
    ];
    const rest = [
      '',
      '>',
      '> >',
      '  >',
      '  b',
      '>   b',
      '> b',
      '    c',
      '>     c',
      '- d',
      '> - d',
      '2. d',
      '  - d',
      '>   - d',
      '  > b',
      '>   > b',
      '>   >',
      '  > - d',
      '> > b',
      '> 2.',
      '-',
      '<b>',
    ];
    const wrong: string[] = [];
    for (const a of first) {
      for (const b of rest) {
        for (const c of rest) {
          const markdown = `${a}\n${b}\n${c}`;
          if (renderTalata(markdown) !== renderOracle(markdown)) {
            wrong.push(markdown);
          }
        }
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('random documents', () => {
    const random = createRandom(51);
    // No `![`: the two renderers write line endings in `alt` differently.
    const parts = [
      'a',
      'b',
      ' ',
      '  ',
      '    ',
      '\t',
      '\n',
      '\n',
      '\n',
      '\n\n',
      '>',
      '> ',
      '- ',
      '* ',
      '-',
      '1. ',
      '2. ',
      '2)',
      '`',
      '``',
      '```',
      '~~~\n',
      '<b>',
      '<div>',
      '<b',
      '</b>',
      '<!@c>',
      '#',
      '# ',
      '===',
      '---',
      '[a]',
      '[a][',
      '](u)',
      '[a]: u',
      ' (t)',
      ' (t(',
      '"t"',
      '&lt;',
      '\\',
      '*',
      '**',
      '_',
      '<!--',
      '-->',
      '<a!b@c.d>',
    ];
    const wrong: string[] = [];
    let compared = 0;
    for (let i = 0; i < 20_000; i++) {
      let markdown = '';
      for (let count = 2 + random.int(12); count > 0; count--) {
        markdown += random.pick(parts);
      }
      // commonmark.js refuses a definition with a tab at its end. The spec
      // allows spaces and tabs there.
      if (/\]:[^\n]*\t/.test(markdown)) {
        continue;
      }
      compared++;
      if (renderTalata(markdown) !== renderOracle(markdown)) {
        wrong.push(markdown);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect(compared).toBeGreaterThan(18_000);
  });
});
