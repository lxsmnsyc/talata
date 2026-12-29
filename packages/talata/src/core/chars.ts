// Character codes used across the parser.
export const TAB = 9;
export const LF = 10;
export const CR = 13;
export const SPACE = 32;
export const NUMBER_SIGN = 35; // #
export const ASTERISK = 42; // *
export const DASH = 45; // -
export const UNDERSCORE = 95; // _
export const BOM = 0xfeff;

export function isSpaceOrTab(code: number): boolean {
  return code === SPACE || code === TAB;
}

/**
 * The code point that ends at `end` in `text`, not reading before `floor`,
 * or -1 when `end` is `floor`. A surrogate pair counts as one code point.
 */
export function codePointBefore(text: string, end: number, floor: number): number {
  if (end === floor) {
    return -1;
  }
  const low = text.charCodeAt(end - 1);
  if (low >= 0xdc00 && low <= 0xdfff && end - 2 >= floor) {
    const high = text.charCodeAt(end - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return (high - 0xd800) * 0x400 + low - 0xdc00 + 0x10000;
    }
  }
  return low;
}

/**
 * The code point that starts at `start` in `text`, not reading at or past
 * `ceiling`, or -1 when `start` is `ceiling`.
 */
export function codePointAt(text: string, start: number, ceiling: number): number {
  if (start === ceiling) {
    return -1;
  }
  const high = text.charCodeAt(start);
  if (high >= 0xd800 && high <= 0xdbff && start + 1 < ceiling) {
    const low = text.charCodeAt(start + 1);
    if (low >= 0xdc00 && low <= 0xdfff) {
      return (high - 0xd800) * 0x400 + low - 0xdc00 + 0x10000;
    }
  }
  return high;
}
