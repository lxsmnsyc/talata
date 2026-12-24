import type { ExtensionFuzz } from './ext';

// Characters whose class the CJK-friendly rules read differently: CJK letters
// and punctuation, Hangul, a supplementary ideograph, variation selectors,
// curly quotes, full-width forms, an emoji and a symbol in text presentation.
const pieces = [
  '漢',
  'か',
  '。',
  '「',
  '」',
  '（',
  '）',
  '한',
  '𠮷',
  '\u{e0100}',
  '︁',
  '︎',
  '“',
  '’',
  'Ａ',
  '！',
  '😀',
  '♠\ufe0e',
  '　',
];

/** Fuzz hook for `talata/cjk-friendly`: CJK text next to delimiter runs. */
const fuzz: ExtensionFuzz = {
  name: 'cjkFriendly',
  // It replaces the core emphasis rules, and the fuzzer turns on every ready
  // extension at once, so it joins only with `pnpm fuzz --cjk`.
  ready: process.env.TALATA_FUZZ_CJK === '1',
  nodeTypes: [],
  inline(random, text) {
    const marker = random.pick(['*', '**', '_', '__', '~', '~~', '***']);
    const side = (): string => (random.chance(0.8) ? random.pick(pieces) : '');
    return side() + marker + side() + text() + side() + marker + side();
  },
};

export default fuzz;
