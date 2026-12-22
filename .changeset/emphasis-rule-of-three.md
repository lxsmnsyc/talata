---
'talata': patch
---

Emphasis follows the CommonMark rule of 3 when a run of `*` or `_` pairs more than once.
`3*4=*12**` now gives `3*4=<em>12</em>*`, as in other CommonMark parsers, which differs from `mdast-util-from-markdown`.
