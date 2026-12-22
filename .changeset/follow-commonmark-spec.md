---
'talata': patch
---

These inputs now follow the CommonMark spec, and their trees differ from `mdast-util-from-markdown`:

- Lists with any start number or an empty first item start after indented code, and nested in a block quote or list item right after a paragraph.
- A line with only an HTML tag such as `<b>` continues a paragraph in a block quote or list item.
- Code spans and inline HTML leave out the whitespace at the start of a line.
- Indented code leaves out blank lines at its end, and continues after a first line that ends a block quote or list item.
- Fenced code without a closing fence keeps a blank line at its end when a block quote or list item ends it. The same goes for a last line that holds only a container prefix, such as `>`.
- Titles in parentheses cannot hold a `(` without a backslash.
- `[a][` and `[a][b` are a link and text when `a` is defined.
- Two spaces after a tab at the end of a line make a hard break.
- Emphasis markers before a NUL character are not repeated in the text.
- Email autolinks can hold a `!`.
- In a block quote, blank lines at the end of a list no longer make it loose.
- In a block quote, blank lines after a nested list make the outer list loose.
