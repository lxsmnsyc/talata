import { ASTERISK, UNDERSCORE } from '../../core/chars';
import type { InlineRule, InlineState } from '../../core/inline';
import emphasis, { emitRun, resolveEmphasis } from '../../inline/emphasis';
import autolinkLiteral, { parseAutolinkLiteralAfterAttention } from '../../gfm/autolink-literal';
import strikethrough, { resolveStrikethrough, takeTildes } from '../../gfm/strikethrough';
import {
  CJK,
  CJK_OR_IVS,
  IVS,
  PUNCTUATION,
  SPACE_OR_PUNCTUATION,
  WHITESPACE,
  classifyCodePoint,
  classifyPreceding,
  codePointAt,
  codePointBefore,
  isNonCjkPunctuation,
} from './classify';

// Emphasis and strikethrough with the delimiter rules of
// micromark-extension-cjk-friendly and its GFM strikethrough companion. Only
// whether a run can open or close changes; pairing is the core's.

const TILDE = 126;

/** What surrounds the delimiter run from `start` to `end`. */
interface Sides {
  /** The code point before the run, -1 at the start of the line. */
  previous: number;
  /** The class of `previous`. */
  before: number;
  /** The class of the character before the run, past a variation selector. */
  beforePrimary: number;
  /** The code point after the run, -1 at the end of the line. */
  next: number;
  /** The class of `next`. */
  after: number;
}

function readSides(state: InlineState, start: number, end: number): Sides {
  const text = state.source.text;
  const floor = state.ranges[state.range];
  const previous = codePointBefore(text, start, floor);
  const before = classifyCodePoint(previous);
  const previousStart = previous > 0xffff ? start - 2 : start - 1;
  // The util looks back within one micromark chunk, and a NUL ends a chunk.
  const isAfterNul = state.source.withNul?.charCodeAt(previousStart - 1) === 0;
  const beforePrimary = isAfterNul
    ? before
    : classifyPreceding(text, before, previous, previousStart, floor);
  const next = codePointAt(text, end, state.end);
  return { previous, before, beforePrimary, next, after: classifyCodePoint(next) };
}

function parseRun(state: InlineState): boolean {
  const text = state.source.text;
  const start = state.pos;
  const marker = text.charCodeAt(start);
  let pos = start + 1;
  while (pos < state.end && text.charCodeAt(pos) === marker) {
    pos++;
  }
  const { previous, beforePrimary, next, after } = readSides(state, start, pos);
  const beforeNonCjkPunctuation = isNonCjkPunctuation(beforePrimary);
  const beforeSpaceOrNonCjkPunctuation =
    beforeNonCjkPunctuation ||
    (beforePrimary & WHITESPACE) !== 0 ||
    previous === ASTERISK ||
    previous === UNDERSCORE;
  const afterNonCjkPunctuation = isNonCjkPunctuation(after);
  const afterSpaceOrNonCjkPunctuation =
    afterNonCjkPunctuation ||
    (after & WHITESPACE) !== 0 ||
    next === ASTERISK ||
    next === UNDERSCORE;
  // With GFM, a `~` next to the run counts like a letter (micromark's
  // attention markers).
  const gfm = state.options.gfm;
  if (gfm) {
    // What `attentionOrder` records; this rule runs before it.
    state.attentionFirst ??= true;
  }
  const open =
    !afterSpaceOrNonCjkPunctuation ||
    (afterNonCjkPunctuation &&
      (beforeSpaceOrNonCjkPunctuation || (beforePrimary & CJK_OR_IVS) !== 0)) ||
    (gfm && next === TILDE);
  const close =
    !beforeSpaceOrNonCjkPunctuation ||
    (beforeNonCjkPunctuation && (afterSpaceOrNonCjkPunctuation || (after & CJK) !== 0)) ||
    (gfm && previous === TILDE);
  const canOpen =
    marker === ASTERISK ? open : open && ((beforePrimary & SPACE_OR_PUNCTUATION) !== 0 || !close);
  const canClose =
    marker === ASTERISK ? close : close && ((after & SPACE_OR_PUNCTUATION) !== 0 || !open);
  state.pos = pos;
  emitRun(state, marker, start, pos, canOpen, canClose);
  return true;
}

function parseTildes(state: InlineState): boolean {
  const start = state.pos;
  const pos = takeTildes(state);
  if (pos === -1) {
    return true;
  }
  const { before, beforePrimary, after } = readSides(state, start, pos);
  const beforeNonCjkPunctuation = isNonCjkPunctuation(beforePrimary);
  const beforeSpaceOrNonCjkPunctuation =
    beforeNonCjkPunctuation || (beforePrimary & WHITESPACE) !== 0;
  const afterSpaceOrNonCjkPunctuation = isNonCjkPunctuation(after) || (after & WHITESPACE) !== 0;
  const beforeCjkOrIvs = (beforePrimary & CJK) !== 0 || before === IVS;
  // The util compares the plain class here, so CJK punctuation after the run
  // does not count as punctuation.
  const canOpen =
    !afterSpaceOrNonCjkPunctuation ||
    (after === PUNCTUATION && (beforeSpaceOrNonCjkPunctuation || beforeCjkOrIvs));
  const canClose =
    !beforeSpaceOrNonCjkPunctuation ||
    (beforeNonCjkPunctuation && (afterSpaceOrNonCjkPunctuation || (after & CJK) !== 0));
  emitRun(state, TILDE, start, pos, canOpen, canClose);
  return true;
}

// micromark tries the constructs of a later extension first, so the
// CJK-friendly attention takes a `_` that an email would start with. An email
// that starts before the `_` still holds it, so the autolink rule runs first
// (priority 88) and turns down only emails that start with `_`. Between
// strikethrough and task lists, the resolvers keep their order.
export const cjkEmphasis: InlineRule = {
  name: 'cjkFriendlyEmphasis',
  priority: 89,
  triggers: emphasis.triggers,
  parse: parseRun,
  resolve: resolveEmphasis,
};

export const cjkStrikethrough: InlineRule = {
  name: 'cjkFriendlyStrikethrough',
  priority: strikethrough.priority,
  triggers: strikethrough.triggers,
  gfm: true,
  parse: parseTildes,
  resolve: resolveStrikethrough,
};

export const cjkAutolinkLiteral: InlineRule = {
  name: 'cjkFriendlyAutolinkLiteral',
  priority: 88,
  triggers: autolinkLiteral.triggers,
  gfm: true,
  parse: parseAutolinkLiteralAfterAttention,
};
