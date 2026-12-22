import type { Code } from 'mdast';
import type { BlockRule, BlockState, OpenBlock } from '../core/blocks';
import { consumeColumns, isLastLine } from '../core/line';
import type { Line } from '../core/line';
import { point, skipLineEnding } from '../core/source';

/**
 * Whether `line` is the last line, has no line ending and nothing is left
 * after the container prefixes (`> ```\n> a\n>`). micromark then ends an open
 * fenced code or HTML block right after the previous line ending. The last
 * line of a nested document without a final line ending counts too.
 */
export function isEmptyLastLine(line: Line): boolean {
  return line.start === line.end && line.partialTab === 0 && isLastLine(line);
}

/**
 * Consumes up to `columns` columns of indentation and returns the rest of the
 * line. Columns left of a split tab become spaces.
 */
export function lineContent(line: Line, columns: number): string {
  consumeColumns(line, columns);
  const rest = line.text.slice(line.start, line.end);
  const value = line.partialTab > 0 ? ' '.repeat(line.partialTab) + rest : rest;
  line.start = line.end;
  return value;
}

function continuesCode(_state: BlockState, line: Line): boolean {
  return line.blank || line.indent >= 4;
}

class OpenIndentedCode implements OpenBlock {
  name = 'codeIndented';
  isContainer = false;
  acceptsLazy = false;
  start: number;
  /** End of the last line that is not blank. */
  end: number;
  /** End of the last line seen. */
  last: number;
  value: string;
  /** Blank lines that may still turn out to be trailing. */
  pending = '';
  continue: (state: BlockState, line: Line) => boolean = continuesCode;

  constructor(start: number, end: number, value: string) {
    this.start = start;
    this.end = end;
    this.last = end;
    this.value = value;
  }

  addLine(state: BlockState, line: Line): void {
    const text = state.source.text;
    const eol = text.slice(this.last, skipLineEnding(text, this.last));
    this.last = line.end;
    if (line.blank) {
      // Kept only if code follows, with the whitespace past the indentation.
      this.pending += eol + (line.indent < 4 ? '' : lineContent(line, 4));
      return;
    }
    this.value += this.pending + eol + lineContent(line, 4);
    this.pending = '';
    this.end = line.end;
  }

  close(state: BlockState): Code {
    return {
      type: 'code',
      lang: null,
      meta: null,
      value: this.value,
      position: { start: point(state.source, this.start), end: point(state.source, this.end) },
    };
  }
}

const codeIndented: BlockRule = {
  name: 'codeIndented',
  priority: 800,
  canInterruptParagraph: false,
  start(_state: BlockState, line: Line): OpenBlock | undefined {
    if (line.indent < 4) {
      return undefined;
    }
    const start = line.start;
    const value = lineContent(line, 4);
    return new OpenIndentedCode(start, line.end, value);
  },
};

export default codeIndented;
