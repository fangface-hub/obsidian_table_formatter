import { Text } from "@codemirror/state";
import { hasUnescapedPipe, isDelimiterRow, parseRowLayout, splitRow } from "./tableFormatter";

export interface IndentedTable {
  startLine: number;
  endLine: number;
  indentation: number;
  markdown: string;
}

export function getIndentedTableCellPosition(
  doc: Text,
  table: IndentedTable,
  rowIndex: number,
  cellIndex: number
): number | null {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex) || rowIndex < 0 || cellIndex < 0) {
    return null;
  }

  const lineNumber = table.startLine + (rowIndex === 0 ? 0 : rowIndex + 1) + 1;
  if (lineNumber > table.endLine + 1 || lineNumber > doc.lines) {
    return null;
  }

  const line = doc.line(lineNumber);
  const layout = parseRowLayout(line.text);
  if (!layout) {
    return null;
  }

  const cell = layout.cells[cellIndex];
  if (!cell) {
    return line.to;
  }
  const trimmedStart = line.text.trimStart();
  const leading = line.text.length - trimmedStart.length;
  return line.from + leading + (trimmedStart.startsWith("|") ? 1 : 0) + cell.contentStart;
}

function indentationWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    width += char === "\t" ? 4 - width % 4 : 1;
  }
  return width;
}

export function findIndentedTables(lines: string[]): IndentedTable[] {
  return findTables(lines, true);
}

export function findTablesForIndentation(lines: string[]): IndentedTable[] {
  return findTables(lines, false);
}

function findTables(lines: string[], nestedOnly: boolean): IndentedTable[] {
  const tables: IndentedTable[] = [];
  const listIndents: number[] = [];
  let fence: { marker: string; length: number } | null = null;
  let inComment = false;
  let htmlBlock: string | null = null;
  let inFrontmatter = lines[0]?.trim() === "---";

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (inFrontmatter) {
      if (i > 0 && /^(?:---|\.\.\.)\s*$/.test(line)) {
        inFrontmatter = false;
      }
      continue;
    }

    const trimmed = line.trimStart();
    if (fence) {
      const closing = trimmed.match(/^(`+|~+)\s*$/);
      if (closing && closing[1][0] === fence.marker && closing[1].length >= fence.length) {
        fence = null;
      }
      continue;
    }
    if (inComment) {
      if (line.includes("-->")) {
        inComment = false;
      }
      continue;
    }
    const commentStart = line.indexOf("<!--");
    if (commentStart >= 0) {
      inComment = line.indexOf("-->", commentStart + 4) < 0;
      continue;
    }
    if (htmlBlock) {
      if (new RegExp(`</${htmlBlock}\\s*>`, "i").test(line)) {
        htmlBlock = null;
      }
      continue;
    }
    const htmlStart = trimmed.match(/^<(pre|script|style|textarea)(?:\s|>|$)/i);
    if (htmlStart) {
      if (!new RegExp(`</${htmlStart[1]}\\s*>`, "i").test(trimmed)) {
        htmlBlock = htmlStart[1];
      }
      continue;
    }
    if (!trimmed) {
      continue;
    }

    const leading = line.slice(0, line.length - trimmed.length);
    const indent = indentationWidth(leading);
    const listMarker = trimmed.match(/^([-+*]|\d{1,9}[.)])([ \t]+)/);
    while (listIndents.length > 0 && indent < listIndents[listIndents.length - 1]) {
      listIndents.pop();
    }

    if (listMarker) {
      const parentIndent = listIndents[listIndents.length - 1] ?? 0;
      if (indent < parentIndent + 4) {
        const prefix = leading + listMarker[0];
        const markerIndent = indentationWidth(prefix);
        const spacing = markerIndent - indent - listMarker[1].length;
        const contentIndent = spacing <= 4 ? markerIndent : indent + listMarker[1].length + 1;
        listIndents.push(contentIndent);
        const content = trimmed.slice(listMarker[0].length);
        const opening = content.match(/^(`{3,}|~{3,})/);
        if (opening) {
          fence = { marker: opening[1][0], length: opening[1].length };
        }
      }
      continue;
    }

    const opening = trimmed.match(/^(`{3,}|~{3,})/);
    if (opening) {
      fence = { marker: opening[1][0], length: opening[1].length };
      continue;
    }

    const listIndent = listIndents[listIndents.length - 1];
    if ((nestedOnly && (listIndent === undefined || indent >= listIndent + 4)) || i + 1 >= lines.length) {
      continue;
    }

    const delimiter = lines[i + 1];
    const delimiterLeading = delimiter.match(/^[ \t]*/)?.[0] ?? "";
    if (
      indentationWidth(delimiterLeading) !== indent ||
      !hasUnescapedPipe(line) ||
      !isDelimiterRow(delimiter) ||
      splitRow(line).length !== splitRow(delimiter).length
    ) {
      continue;
    }

    let end = i + 1;
    while (end + 1 < lines.length) {
      const next = lines[end + 1];
      const nextLeading = next.match(/^[ \t]*/)?.[0] ?? "";
      if (indentationWidth(nextLeading) !== indent || !hasUnescapedPipe(next)) {
        break;
      }
      end += 1;
    }

    tables.push({
      startLine: i,
      endLine: end,
      indentation: indent,
      markdown: lines.slice(i, end + 1).map((row) => row.trimStart()).join("\n")
    });
    i = end;
  }
  return tables;
}
