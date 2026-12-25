export interface TableFormatterSettings {
  paddingSpaces: number | null;
  dashCount: number | null;
  editingAssistEnabled: boolean;
  modifyFormatDelaySeconds: number;
  tableIndentFormatMode: TableIndentFormatMode;
  emptyCellFormatMode: EmptyCellFormatMode;
  indentedTablePreviewEnabled: boolean;
  tableIndentWithTabEnabled: boolean;
}

export type TableIndentFormatMode = "preserve" | "remove";

export type EmptyCellFormatMode = "pad" | "single";

export const DEFAULT_SETTINGS: TableFormatterSettings = {
  paddingSpaces: null,
  dashCount: null,
  editingAssistEnabled: true,
  modifyFormatDelaySeconds: 3,
  tableIndentFormatMode: "preserve",
  emptyCellFormatMode: "pad",
  indentedTablePreviewEnabled: true,
  tableIndentWithTabEnabled: true
};

export type ColumnAlignment = "none" | "left" | "right" | "center";

type ParsedTable = {
  rows: string[][];
};

export type RowLayoutCell = {
  start: number;
  end: number;
  contentStart: number;
  contentLength: number;
};

export type RowLayout = {
  cells: RowLayoutCell[];
};

export function formatMarkdownTables(content: string, settings: TableFormatterSettings): string {
  const lines = content.split(/\r?\n/);
  const output: string[] = [];
  let inCodeFence = false;

  let i = 0;
  while (i < lines.length) {
    if (isFenceLine(lines[i])) {
      inCodeFence = !inCodeFence;
      output.push(lines[i]);
      i += 1;
      continue;
    }

    if (inCodeFence) {
      output.push(lines[i]);
      i += 1;
      continue;
    }

    if (!isTableStart(lines, i)) {
      output.push(lines[i]);
      i += 1;
      continue;
    }

    const start = i;
    const tablePrefix = getTablePrefix(lines[start], settings.tableIndentFormatMode);
    let end = i + 1;
    while (end + 1 < lines.length && looksLikeTableRow(lines[end + 1])) {
      end += 1;
    }

    const blockLines = lines.slice(start, end + 1);
    const formatted = formatTableBlock(blockLines, settings, tablePrefix);
    output.push(...formatted);
    i = end + 1;
  }

  return output.join("\n");
}

function getTablePrefix(line: string, indentFormatMode: TableIndentFormatMode): string {
  const blockquotePrefix = getBlockquotePrefix(line);
  if (indentFormatMode === "remove") {
    return blockquotePrefix;
  }

  const remaining = line.slice(blockquotePrefix.length);
  const indentation = remaining.match(/^[\t ]*/)?.[0] ?? "";
  return `${blockquotePrefix}${indentation}`;
}

function isFenceLine(line: string): boolean {
  const trimmed = line.trimStart();
  return trimmed.startsWith("```") || trimmed.startsWith("~~~");
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) {
    return false;
  }

  const first = lines[index];
  const second = lines[index + 1];

  return looksLikeTableRow(first) && isDelimiterRow(second);
}

export function looksLikeTableRow(line: string): boolean {
  const trimmed = stripBlockquotePrefix(line).trim();
  return trimmed.includes("|") && trimmed.length > 0;
}

export function isDelimiterRow(line: string): boolean {
  const cells = splitRow(line);
  if (cells.length === 0) {
    return false;
  }

  return cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
}

type CellPart = {
  text: string;
  start: number;
  end: number;
};

function isEscapedPipe(text: string, index: number): boolean {
  let backslashCount = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    backslashCount += 1;
  }

  return backslashCount % 2 === 1;
}

export function hasUnescapedPipe(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "|" && !isEscapedPipe(text, i)) {
      return true;
    }
  }
  return false;
}

function splitRowIntoParts(text: string): CellPart[] {
  const parts: CellPart[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "|" && !isEscapedPipe(text, i)) {
      parts.push({
        text: text.slice(start, i),
        start,
        end: i
      });
      start = i + 1;
    }
  }

  parts.push({
    text: text.slice(start),
    start,
    end: text.length
  });

  return parts;
}

export function splitRow(line: string): string[] {
  const trimmed = stripBlockquotePrefix(line).trim();
  let text = trimmed;

  if (text.startsWith("|")) {
    text = text.slice(1);
  }
  if (text.endsWith("|") && !isEscapedPipe(text, text.length - 1)) {
    text = text.slice(0, -1);
  }

  return splitRowIntoParts(text).map((cell) => cell.text.trim());
}

export function getBlockquotePrefix(line: string): string {
  const match = line.match(/^\s*(?:>\s*)+/);
  return match ? match[0] : "";
}

function stripBlockquotePrefix(line: string): string {
  const prefix = getBlockquotePrefix(line);
  if (!prefix) {
    return line;
  }

  return line.slice(prefix.length);
}

export function parseRowLayout(line: string): RowLayout | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) {
    return null;
  }

  let body = trimmed;
  const hasLeadingPipe = body.startsWith("|");
  const hasTrailingPipe = body.endsWith("|") && !isEscapedPipe(body, body.length - 1);

  if (hasLeadingPipe) {
    body = body.slice(1);
  }
  if (hasTrailingPipe) {
    body = body.slice(0, -1);
  }

  const parts = splitRowIntoParts(body);
  const cells: RowLayoutCell[] = [];

  parts.forEach((part) => {
    const leadingSpaces = part.text.length - part.text.trimStart().length;
    const content = part.text.trim();
    const contentStart = part.start + leadingSpaces;
    const start = part.start;
    const end = part.end;

    cells.push({
      start,
      end,
      contentStart,
      contentLength: content.length
    });
  });

  return {
    cells
  };
}

function parseTable(lines: string[]): ParsedTable {
  const rows = lines.map(splitRow);

  return {
    rows
  };
}

function formatTableBlock(lines: string[], settings: TableFormatterSettings, prefix: string): string[] {
  const parsed = parseTable(lines);
  const columnCount = Math.max(...parsed.rows.map((row) => row.length));

  const normalizedRows = parsed.rows.map((row) => {
    const cloned = row.slice();
    while (cloned.length < columnCount) {
      cloned.push("");
    }
    return cloned;
  });

  const contentWidths = new Array<number>(columnCount).fill(0);
  normalizedRows.forEach((row, rowIndex) => {
    if (rowIndex === 1) {
      return;
    }
    row.forEach((cell, colIndex) => {
      contentWidths[colIndex] = Math.max(contentWidths[colIndex], cell.length);
    });
  });

  const originalDelimiterCells = normalizedRows[1] ?? [];
  const delimiterRow = new Array<string>(columnCount).fill("").map((_, colIndex) => {
    const dashCount = settings.dashCount ?? Math.max(3, contentWidths[colIndex]);
    const alignment = detectColumnAlignment(originalDelimiterCells[colIndex] ?? "");
    return buildDelimiterCell(dashCount, alignment);
  });

  const formattedRows: string[] = [];
  for (let rowIndex = 0; rowIndex < normalizedRows.length; rowIndex += 1) {
    if (rowIndex === 1) {
      formattedRows.push(
        formatRow(delimiterRow, settings.paddingSpaces, true, settings.emptyCellFormatMode)
      );
      continue;
    }

    const row = normalizedRows[rowIndex];
    formattedRows.push(
      formatRow(row, settings.paddingSpaces, false, settings.emptyCellFormatMode)
    );
  }

  if (!prefix) {
    return formattedRows;
  }

  return formattedRows.map((row) => `${prefix}${row}`);
}

export function detectColumnAlignment(cell: string): ColumnAlignment {
  const trimmed = cell.trim();
  const hasLeadingColon = trimmed.startsWith(":");
  const hasTrailingColon = trimmed.endsWith(":");

  if (hasLeadingColon && hasTrailingColon) {
    return "center";
  }
  if (hasLeadingColon) {
    return "left";
  }
  if (hasTrailingColon) {
    return "right";
  }
  return "none";
}

function buildDelimiterCell(dashCount: number, alignment: ColumnAlignment): string {
  const dashes = "-".repeat(Math.max(1, dashCount));
  const leadingColon = alignment === "left" || alignment === "center" ? ":" : "";
  const trailingColon = alignment === "right" || alignment === "center" ? ":" : "";

  return `${leadingColon}${dashes}${trailingColon}`;
}

function formatRow(
  row: string[],
  paddingSpaces: number | null,
  isDelimiter: boolean,
  emptyCellFormatMode: EmptyCellFormatMode = DEFAULT_SETTINGS.emptyCellFormatMode
): string {
  const collapseEmptyCell = !isDelimiter && emptyCellFormatMode === "single";

  if (paddingSpaces === null) {
    const minimal = row.map((cell) => {
      const value = cell.trim();
      if (value === "" && collapseEmptyCell) {
        return " ";
      }

      return ` ${value} `;
    });
    return `|${minimal.join("|")}|`;
  }

  const padded = row.map((cell) => {
    const left = " ".repeat(paddingSpaces);
    const right = " ".repeat(paddingSpaces);

    if (isDelimiter) {
      const delimiter = cell;
      return `${left}${delimiter}${right}`;
    }

    const value = cell.trim();
    if (value === "" && collapseEmptyCell && paddingSpaces > 0) {
      return " ";
    }

    return `${left}${value}${right}`;
  });

  return `|${padded.join("|")}|`;
}
