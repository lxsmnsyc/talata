import { codePointBefore } from '../../core/chars';
import { classifyCharacter } from '../../inline/classify';
import { widths } from './width';

// Character classes of the CJK-friendly emphasis rules, as
// micromark-extension-cjk-friendly-util computes them.
// A supplementary ideograph counts as CJK. The values are bit sets with the util's numbers, so tests
// can compare them directly.

export const WHITESPACE = 1;
export const PUNCTUATION = 2;
export const SPACE_OR_PUNCTUATION = 3;
export const CJK = 4096;
export const CJK_PUNCTUATION = 4098;
/** An Ideographic Variation Selector, U+E0100 to U+E01EF. */
export const IVS = 8192;
export const CJK_OR_IVS = 12288;
/** A general-use variation selector other than the emoji one, U+FE00 to U+FE0E. */
export const VARIATION_SELECTOR = 16384;

const emojiPresentation = /\p{Emoji_Presentation}/u;
const hangul = /\p{sc=Hangul}/u;
const punctuation = /\p{P}|\p{S}/u;

/** The kind of `code` in `widths`, or 0 for neutral. */
function widthKind(code: number): number {
  let low = 0;
  let high = widths.length / 3 - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const index = middle * 3;
    if (code < widths[index]) {
      high = middle - 1;
    } else if (code > widths[index + 1]) {
      low = middle + 1;
    } else {
      return widths[index + 2];
    }
  }
  return 0;
}

/** True for CJK, null for an IVS, false otherwise. `code` is U+1100 or more. */
function cjkOrIvs(code: number): boolean | null {
  const kind = widthKind(code);
  if (kind === 1) {
    return true;
  }
  if (kind === 2) {
    return !emojiPresentation.test(String.fromCodePoint(code));
  }
  if (kind === 3) {
    return code >= 0xe0100 && code <= 0xe01ef ? null : false;
  }
  return hangul.test(String.fromCodePoint(code));
}

/** The class of code point `code`; -1, the edge of a line, is whitespace. */
export function classifyCodePoint(code: number): number {
  if (code < 0x1100) {
    return code === -1 ? WHITESPACE : classifyCharacter(code);
  }
  // U+1100 and up holds no whitespace outside the BMP; classifyCharacter
  // knows the BMP ones.
  if (code < 0x10000 && classifyCharacter(code) === WHITESPACE) {
    return WHITESPACE;
  }
  if (code >= 0xfe00 && code <= 0xfe0e) {
    return VARIATION_SELECTOR;
  }
  const kind = cjkOrIvs(code);
  if (kind === null) {
    return IVS;
  }
  let value = kind ? CJK : 0;
  if (punctuation.test(String.fromCodePoint(code))) {
    value |= PUNCTUATION;
  }
  return value;
}

/**
 * The class of the character before a delimiter run, given the class
 * `before` of the code point `previous` that starts at `previousStart`. A
 * variation selector takes the class of the character it follows, as the
 * util's `classifyPrecedingCharacter` does.
 */
export function classifyPreceding(
  text: string,
  before: number,
  previous: number,
  previousStart: number,
  floor: number,
): number {
  if (before !== VARIATION_SELECTOR) {
    return before;
  }
  const twoPrevious = codePointBefore(text, previousStart, floor);
  // The util reads U+0000 as "no character", like the start of the line.
  if (twoPrevious <= 0) {
    return before;
  }
  const twoBefore = classifyCodePoint(twoPrevious);
  if ((twoBefore & WHITESPACE) !== 0) {
    return before;
  }
  // A curly quote with U+FE01 is the CJK (full-width) form.
  if (
    previous === 0xfe01 &&
    (twoPrevious === 0x2018 ||
      twoPrevious === 0x2019 ||
      twoPrevious === 0x201c ||
      twoPrevious === 0x201d)
  ) {
    return CJK_PUNCTUATION;
  }
  return twoBefore & ~IVS;
}

/** Punctuation that is not CJK. */
export function isNonCjkPunctuation(kind: number): boolean {
  return (kind & CJK_PUNCTUATION) === PUNCTUATION;
}
