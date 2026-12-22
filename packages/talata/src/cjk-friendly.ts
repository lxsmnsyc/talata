import { cachedExtension } from './ext/api';
import type { Extension } from './ext/api';
import { cjkAutolinkLiteral, cjkEmphasis, cjkStrikethrough } from './ext/cjk-friendly/rules';

/**
 * Emphasis, strong and (with `gfm`) strikethrough that work next to Chinese,
 * Japanese and Korean text, as in `**「強調」**です`. Matches
 * `micromark-extension-cjk-friendly`, plus
 * `micromark-extension-cjk-friendly-gfm-strikethrough` when `gfm` is on, except
 * where those differ from the CommonMark spec.
 */
// oxlint-disable-next-line import/prefer-default-export -- subpaths export named factories, as talata/math does
export function cjkFriendly(): Extension {
  return cachedExtension('cjkFriendly', () => ({
    name: 'talata:cjk-friendly',
    inlineRules: [cjkEmphasis, cjkStrikethrough, cjkAutolinkLiteral],
    disable: { inline: ['emphasis', 'strikethrough', 'autolinkLiteral'] },
  }));
}
