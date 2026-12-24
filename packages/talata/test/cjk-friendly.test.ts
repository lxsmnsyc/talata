import {
  classifyCharacter,
  classifyPrecedingCharacter,
} from 'micromark-extension-cjk-friendly-util';
import { describe, expect, it } from 'vitest';
import { cjkFriendly } from '../src/cjk-friendly';
import { fromMarkdown } from '../src';
import { classifyCodePoint, classifyPreceding } from '../src/ext/cjk-friendly/classify';
import { createRandom } from './fuzz/random';
import { parseReference, parseTalata } from './parsers';
import { describeDiff, firstDiff } from './tree-diff';

const names = ['cjkFriendly'] as const;

function expectSame(value: string, gfm: boolean): void {
  const expected = parseReference(value, gfm, names);
  const actual = parseTalata(value, gfm, names);
  const diff = firstDiff(expected, actual);
  expect(diff === undefined ? undefined : describeDiff(diff), JSON.stringify(value)).toBe(
    undefined,
  );
}

describe('classes', () => {
  it('match the util for every code point', () => {
    const wrong: string[] = [];
    for (let code = 0; code <= 0x10ffff && wrong.length < 10; code++) {
      const expected = classifyCharacter(code);
      if (classifyCodePoint(code) !== expected) {
        wrong.push(`U+${code.toString(16)}: ${classifyCodePoint(code)} != ${expected}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('match the util before a variation selector', () => {
    const selectors = [0xfe00, 0xfe01, 0xfe0e];
    const previous = [-1, 0, 0x20, 0x61, 0x2a, 0x2018, 0x201d, 0x3002, 0x6f22, 0x20bb7, 0xe0100];
    for (const selector of selectors) {
      for (const two of previous) {
        const text = (two === -1 ? '' : String.fromCodePoint(two)) + String.fromCharCode(selector);
        const at = text.length - 1;
        const before = classifyCharacter(selector);
        const expected = classifyPrecedingCharacter(
          before,
          () => (two === -1 ? null : two),
          selector,
        );
        expect(classifyPreceding(text, before, selector, at, 0), text).toBe(expected);
      }
    }
  });
});

// From the issue (lxsmnsyc/talata#39) and the specification of
// tats-u/markdown-cjk-friendly. The expected trees come from the reference.
const inputs = [
  '**CommonMark（事実上の標準）**では**このような強調の適用範囲がぐちゃぐちゃになります。**この文も犯人です。',
  'In **CommonMark (the de facto standard)**, **the scope of this kind of emphasis gets all messed up.** This sentence is also a culprit.',
  '**「強調」**です',
  '*ありがとう。*だよ',
  '__「強調」__です',
  '_「強調」_です',
  '**〔重要〕**문장',
  '한국어**「a」**입니다',
  '𠮷**「a」**𠮷',
  '**「a」**𠮷',
  '葛\u{e0100}**「a」**b',
  '**「a」**葛\u{e0100}',
  '葛\u{e0100}**(a)**漢',
  '葛\u{e0100}~~(a)~~漢',
  '漢**(a)**漢',
  '(**a**)漢',
  '“︁**a**',
  'a**“︁**b',
  '“︀**「a」**b',
  ' ︎**「a」**b',
  '漢︎**「a」**b',
  '😀**「a」**b',
  '**a**😀',
  '~~「削除」~~です',
  '~「削除」~です',
  '***「強調」***です',
  '**「a」**_b_',
  '*「a」*~b~',
  '[**「リンク」**](u)です',
  '**「a\n」**b',
  '`**「a」**`です',
  '\\**「a」**です',
  // GFM email literals: micromark tries the CJK attention first at `_`.
  '_@.c',
  '_a@b.c',
  '漢_a@b.c',
  '漢_a@.c',
  'x_a@b.c',
  // An email that starts before the `_` still holds it, with positions.
  '+_@.o',
  'a_@.c',
  'first_last@b.c',
  '*x* a_b@c.d',
  // The look-behind past a variation selector stops at a NUL.
  '\0\ufe01_か_',
  '漢\0\ufe00_か_',
  '~\0\ufe01~',
  // From lxsmnsyc/talata#45: a closing run looks past a variation selector.
  '~~♠\ufe0e~~漢',
  '~~♠\ufe0e~~A',
  '~~♠~~漢',
  '漢~~♠\ufe0e~~漢',
  '~~♠\ufe0e~~',
  '~~♠\ufe0e~~ x',
  '~~♠\ufe0e~~.',
  '~~(a)\ufe00~~漢',
  '~♠\ufe0e~漢',
];

describe('reference examples', () => {
  for (const value of inputs) {
    it(JSON.stringify(value), () => {
      expectSame(value, false);
      expectSame(value, true);
    });
  }

  it('changes what the core rules give', () => {
    const value = '**「強調」**です';
    const core = fromMarkdown(value);
    const cjk = fromMarkdown(value, { extensions: [cjkFriendly()] });
    expect(core.children[0]).toMatchObject({ children: [{ type: 'text' }] });
    expect(cjk.children[0]).toMatchObject({ children: [{ type: 'strong' }, { type: 'text' }] });
  });

  it('keeps strikethrough off without gfm', () => {
    expect(fromMarkdown('~~「a」~~b', { extensions: [cjkFriendly()] }).children[0]).toMatchObject({
      children: [{ type: 'text', value: '~~「a」~~b' }],
    });
  });
});

// Short documents over an alphabet of delimiters and characters of every
// class, so most delimiter runs meet a CJK or variation-selector neighbor.
const alphabet = [
  '*',
  '**',
  '_',
  '__',
  '~',
  '~~',
  '漢',
  'か',
  '。',
  '「',
  '」',
  '한',
  '𠮷',
  '\u{e0100}',
  '︁',
  '︎',
  '“',
  '”',
  '😀',
  'Ａ',
  '　',
  'a',
  ' ',
  '.',
  '(',
  ')',
  '\\',
  '`',
  '[',
  '](u)',
  '\n',
  '\t',
  '\0',
  '\ud842',
  '\udfb7',
];

describe('random documents', () => {
  it('match the reference', () => {
    const random = createRandom(39);
    for (let i = 0; i < 3000; i++) {
      let value = '';
      const length = 1 + random.int(14);
      for (let j = 0; j < length; j++) {
        value += random.pick(alphabet);
      }
      expectSame(value, i % 2 === 0);
    }
  }, 60000);

  it('match the reference for strikethrough next to variation selectors', () => {
    const random = createRandom(45);
    const pieces = ['~', '~~', '♠', '(', ')', '。', '漢', 'a', ' ', '\ufe00', '\ufe01', '\ufe0e'];
    for (let i = 0; i < 3000; i++) {
      let value = '';
      const length = 3 + random.int(6);
      for (let j = 0; j < length; j++) {
        value += random.pick(pieces);
      }
      expectSame(value, true);
    }
  }, 60000);
});
