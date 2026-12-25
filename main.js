"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => TableFormatterPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");

// tableFormatter.ts
var DEFAULT_SETTINGS = {
  paddingSpaces: null,
  dashCount: null,
  editingAssistEnabled: true,
  modifyFormatDelaySeconds: 3,
  tableIndentFormatMode: "preserve",
  emptyCellFormatMode: "pad",
  indentedTablePreviewEnabled: true,
  tableIndentWithTabEnabled: true
};
function formatMarkdownTables(content, settings) {
  const lines = content.split(/\r?\n/);
  const output = [];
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
function getTablePrefix(line, indentFormatMode) {
  const blockquotePrefix = getBlockquotePrefix(line);
  if (indentFormatMode === "remove") {
    return blockquotePrefix;
  }
  const remaining = line.slice(blockquotePrefix.length);
  const indentation = remaining.match(/^[\t ]*/)?.[0] ?? "";
  return `${blockquotePrefix}${indentation}`;
}
function isFenceLine(line) {
  const trimmed = line.trimStart();
  return trimmed.startsWith("```") || trimmed.startsWith("~~~");
}
function isTableStart(lines, index) {
  if (index + 1 >= lines.length) {
    return false;
  }
  const first = lines[index];
  const second = lines[index + 1];
  return looksLikeTableRow(first) && isDelimiterRow(second);
}
function looksLikeTableRow(line) {
  const trimmed = stripBlockquotePrefix(line).trim();
  return trimmed.includes("|") && trimmed.length > 0;
}
function isDelimiterRow(line) {
  const cells = splitRow(line);
  if (cells.length === 0) {
    return false;
  }
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
}
function isEscapedPipe(text, index) {
  let backslashCount = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    backslashCount += 1;
  }
  return backslashCount % 2 === 1;
}
function hasUnescapedPipe(text) {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "|" && !isEscapedPipe(text, i)) {
      return true;
    }
  }
  return false;
}
function splitRowIntoParts(text) {
  const parts = [];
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
function splitRow(line) {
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
function getBlockquotePrefix(line) {
  const match = line.match(/^\s*(?:>\s*)+/);
  return match ? match[0] : "";
}
function stripBlockquotePrefix(line) {
  const prefix = getBlockquotePrefix(line);
  if (!prefix) {
    return line;
  }
  return line.slice(prefix.length);
}
function parseRowLayout(line) {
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
  const cells = [];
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
function parseTable(lines) {
  const rows = lines.map(splitRow);
  return {
    rows
  };
}
function formatTableBlock(lines, settings, prefix) {
  const parsed = parseTable(lines);
  const columnCount = Math.max(...parsed.rows.map((row) => row.length));
  const normalizedRows = parsed.rows.map((row) => {
    const cloned = row.slice();
    while (cloned.length < columnCount) {
      cloned.push("");
    }
    return cloned;
  });
  const contentWidths = new Array(columnCount).fill(0);
  normalizedRows.forEach((row, rowIndex) => {
    if (rowIndex === 1) {
      return;
    }
    row.forEach((cell, colIndex) => {
      contentWidths[colIndex] = Math.max(contentWidths[colIndex], cell.length);
    });
  });
  const originalDelimiterCells = normalizedRows[1] ?? [];
  const delimiterRow = new Array(columnCount).fill("").map((_, colIndex) => {
    const dashCount = settings.dashCount ?? Math.max(3, contentWidths[colIndex]);
    const alignment = detectColumnAlignment(originalDelimiterCells[colIndex] ?? "");
    return buildDelimiterCell(dashCount, alignment);
  });
  const formattedRows = [];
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
function detectColumnAlignment(cell) {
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
function buildDelimiterCell(dashCount, alignment) {
  const dashes = "-".repeat(Math.max(1, dashCount));
  const leadingColon = alignment === "left" || alignment === "center" ? ":" : "";
  const trailingColon = alignment === "right" || alignment === "center" ? ":" : "";
  return `${leadingColon}${dashes}${trailingColon}`;
}
function formatRow(row, paddingSpaces, isDelimiter, emptyCellFormatMode = DEFAULT_SETTINGS.emptyCellFormatMode) {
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

// indentedTablePreview.ts
var import_view2 = require("@codemirror/view");
var import_obsidian = require("obsidian");

// indentedTableDecorations.ts
var import_state = require("@codemirror/state");
var import_view = require("@codemirror/view");

// indentedTables.ts
function getIndentedTableCellPosition(doc, table, rowIndex, cellIndex) {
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
function indentationWidth(text) {
  let width = 0;
  for (const char of text) {
    width += char === "	" ? 4 - width % 4 : 1;
  }
  return width;
}
function findIndentedTables(lines) {
  return findTables(lines, true);
}
function findTablesForIndentation(lines) {
  return findTables(lines, false);
}
function findTables(lines, nestedOnly) {
  const tables = [];
  const listIndents = [];
  let fence = null;
  let inComment = false;
  let htmlBlock = null;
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
        const opening2 = content.match(/^(`{3,}|~{3,})/);
        if (opening2) {
          fence = { marker: opening2[1][0], length: opening2[1].length };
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
    if (nestedOnly && (listIndent === void 0 || indent >= listIndent + 4) || i + 1 >= lines.length) {
      continue;
    }
    const delimiter = lines[i + 1];
    const delimiterLeading = delimiter.match(/^[ \t]*/)?.[0] ?? "";
    if (indentationWidth(delimiterLeading) !== indent || !hasUnescapedPipe(line) || !isDelimiterRow(delimiter) || splitRow(line).length !== splitRow(delimiter).length) {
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

// indentedTableDecorations.ts
function indentedTableDecorations(isLivePreview, createWidget) {
  function decorate(state, tables) {
    const builder = new import_state.RangeSetBuilder();
    for (const table of tables) {
      const from = state.doc.line(table.startLine + 1).from;
      const to = state.doc.line(table.endLine + 1).to;
      if (state.selection.ranges.some((selection) => selection.from <= to && selection.to >= from)) {
        continue;
      }
      builder.add(from, to, import_view.Decoration.replace({
        block: true,
        widget: createWidget(table, from, state)
      }));
    }
    return builder.finish();
  }
  return import_state.StateField.define({
    create(state) {
      const livePreview = isLivePreview(state);
      const tables = livePreview ? findIndentedTables(state.doc.toString().split("\n")) : [];
      return {
        tables,
        livePreview,
        decorations: livePreview ? decorate(state, tables) : import_view.Decoration.none
      };
    },
    update(value, transaction) {
      const state = transaction.state;
      const livePreview = isLivePreview(state);
      if (!transaction.docChanged && !transaction.selection && livePreview === value.livePreview) {
        return value;
      }
      const tables = livePreview ? transaction.docChanged || !value.livePreview ? findIndentedTables(state.doc.toString().split("\n")) : value.tables : [];
      return {
        tables,
        livePreview,
        decorations: livePreview ? decorate(state, tables) : import_view.Decoration.none
      };
    },
    provide: (field) => import_view.EditorView.decorations.from(field, (value) => value.decorations)
  });
}

// indentedTablePreview.ts
var components = /* @__PURE__ */ new WeakMap();
var TableWidget = class extends import_view2.WidgetType {
  constructor(app, table, from, sourcePath) {
    super();
    this.app = app;
    this.table = table;
    this.from = from;
    this.sourcePath = sourcePath;
  }
  eq(other) {
    return this.from === other.from && this.sourcePath === other.sourcePath && this.table.startLine === other.table.startLine && this.table.endLine === other.table.endLine && this.table.indentation === other.table.indentation && this.table.markdown === other.table.markdown;
  }
  toDOM(view) {
    const element = document.createElement("div");
    element.className = "markdown-rendered";
    element.style.paddingInlineStart = `${this.table.indentation}ch`;
    element.setAttribute("contenteditable", "false");
    const component = new import_obsidian.Component();
    component.load();
    components.set(element, component);
    void import_obsidian.MarkdownRenderer.render(this.app, this.table.markdown, element, this.sourcePath, component).catch((error) => {
      console.error("Table Formatter: failed to render indented table", error);
      element.replaceChildren();
      const source = document.createElement("pre");
      source.textContent = this.table.markdown;
      element.appendChild(source);
    });
    element.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea")) {
        return;
      }
      let anchor = this.from;
      if (event.target instanceof Element) {
        const table = element.querySelector("table");
        let cell = event.target.closest("td, th");
        while (cell && cell.closest("table") !== table) {
          cell = cell.closest("table")?.parentElement?.closest("td, th") ?? null;
        }
        if (cell && table && element.contains(cell)) {
          const row = cell.closest("tr");
          const position = row && getIndentedTableCellPosition(view.state.doc, this.table, row.rowIndex, cell.cellIndex);
          if (position === null) {
            console.error("Table Formatter: failed to locate clicked table cell");
            return;
          }
          anchor = position;
        }
      }
      view.dispatch({ selection: { anchor }, scrollIntoView: false });
      view.focus();
    });
    return element;
  }
  destroy(element) {
    components.get(element)?.unload();
    components.delete(element);
  }
};
function indentedTablePreview(app) {
  return indentedTableDecorations(
    (state) => state.field(import_obsidian.editorLivePreviewField, false) ?? false,
    (table, from, state) => new TableWidget(
      app,
      table,
      from,
      state.field(import_obsidian.editorInfoField, false)?.file?.path ?? ""
    )
  );
}

// tableIndent.ts
var import_state2 = require("@codemirror/state");
var import_view3 = require("@codemirror/view");
function indentSelectedTable(view, outdent, getEditor) {
  const state = view.state;
  if (state.readOnly || state.selection.ranges.length !== 1) {
    return false;
  }
  const selection = state.selection.main;
  if (selection.empty) {
    return false;
  }
  const start = state.doc.lineAt(selection.from);
  const end = state.doc.lineAt(selection.to);
  const endsAtNextLine = selection.to === end.from && end.number > start.number;
  const last = endsAtNextLine ? state.doc.line(end.number - 1) : end;
  if (selection.from !== start.from || !endsAtNextLine && selection.to !== last.to) {
    return false;
  }
  const table = findTablesForIndentation(state.doc.toString().split("\n")).find(
    (candidate) => candidate.startLine === start.number - 1 && candidate.endLine === last.number - 1
  );
  const editor = getEditor(state);
  if (!table || !editor) {
    return false;
  }
  editor.exec(outdent ? "indentLess" : "indentMore");
  const newStart = view.state.doc.line(start.number).from;
  const newEnd = endsAtNextLine ? view.state.doc.line(last.number + 1).from : view.state.doc.line(last.number).to;
  view.dispatch({
    selection: selection.anchor <= selection.head ? { anchor: newStart, head: newEnd } : { anchor: newEnd, head: newStart }
  });
  return true;
}
function tableIndentKeymap(getEditor) {
  return import_state2.Prec.highest(import_view3.keymap.of([
    {
      key: "Tab",
      run: (view) => indentSelectedTable(view, false, getEditor),
      shift: (view) => indentSelectedTable(view, true, getEditor)
    }
  ]));
}

// main.ts
function isRecord(value) {
  return typeof value === "object" && value !== null;
}
var TableFormatterPlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.settings = DEFAULT_SETTINGS;
    this.processingFiles = /* @__PURE__ */ new Set();
    this.modifyFormatTimers = /* @__PURE__ */ new Map();
    this.toggleRibbonEl = null;
    this.toggleStatusBarEl = null;
    this.indentedPreviewExtension = indentedTablePreview(this.app);
    this.indentedPreviewExtensions = [];
    this.tableIndentExtension = tableIndentKeymap((state) => state.field(import_obsidian2.editorInfoField, false)?.editor);
    this.tableIndentExtensions = [];
  }
  async onload() {
    await this.loadSettings();
    this.indentedPreviewExtensions.length = 0;
    if (this.settings.indentedTablePreviewEnabled) {
      this.indentedPreviewExtensions.push(this.indentedPreviewExtension);
    }
    this.tableIndentExtensions.length = 0;
    if (this.settings.tableIndentWithTabEnabled) {
      this.tableIndentExtensions.push(this.tableIndentExtension);
    }
    this.registerEditorExtension([
      this.indentedPreviewExtensions,
      this.tableIndentExtensions
    ]);
    try {
      this.addSettingTab(new TableFormatterSettingTab(this.app, this));
    } catch (error) {
      console.error("Failed to add setting tab:", error);
    }
    this.addRibbonIcon("table", "Format tables in active file", () => {
      void this.formatActiveFile();
    });
    this.toggleRibbonEl = this.addRibbonIcon("power", "", () => {
      void this.toggleEditingAssist();
    });
    this.toggleStatusBarEl = this.addStatusBarItem();
    this.toggleStatusBarEl.addClass("mod-clickable");
    this.toggleStatusBarEl.addEventListener("click", () => {
      void this.toggleEditingAssist();
    });
    this.refreshToggleRibbonButton();
    this.addCommand({
      id: "format-active-markdown-tables",
      name: "Format tables in active file",
      callback: async () => {
        await this.formatActiveFile();
      }
    });
    this.addCommand({
      id: "format-all-markdown-tables",
      name: "Format tables in all files",
      callback: () => {
        this.promptFormatAllFiles();
      }
    });
    this.addCommand({
      id: "toggle-editing-assist",
      name: "Toggle auto-format and focus control while editing",
      callback: async () => {
        await this.toggleEditingAssist();
      }
    });
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (!(file instanceof import_obsidian2.TFile) || file.extension !== "md") {
        return;
      }
      this.scheduleModifyFormat(file);
    }));
  }
  onunload() {
    for (const timer of this.modifyFormatTimers.values()) {
      window.clearTimeout(timer);
    }
    this.modifyFormatTimers.clear();
    this.processingFiles.clear();
  }
  scheduleModifyFormat(file) {
    const pending = this.modifyFormatTimers.get(file.path);
    if (pending !== void 0) {
      window.clearTimeout(pending);
    }
    const timer = window.setTimeout(() => {
      this.modifyFormatTimers.delete(file.path);
      void this.formatAfterModify(file);
    }, this.settings.modifyFormatDelaySeconds * 1e3);
    this.modifyFormatTimers.set(file.path, timer);
  }
  // Guards run when the debounce fires, not when the modify event arrives,
  // so a mode switch or toggle change during the delay is respected.
  async formatAfterModify(file) {
    if (!this.settings.editingAssistEnabled) {
      return;
    }
    const activeView = this.app.workspace.getActiveViewOfType(import_obsidian2.MarkdownView);
    if (!activeView || activeView.file?.path !== file.path) {
      return;
    }
    if (activeView.getMode() !== "source") {
      return;
    }
    await this.handleModify(file);
  }
  async handleModify(file) {
    if (!(file instanceof import_obsidian2.TFile) || file.extension !== "md") {
      return;
    }
    await this.formatFile(file, true);
  }
  async formatActiveFile() {
    const activeFile = this.app.workspace.getActiveFile();
    if (!(activeFile instanceof import_obsidian2.TFile) || activeFile.extension !== "md") {
      new import_obsidian2.Notice("No active Markdown file.");
      return;
    }
    const changed = await this.formatFile(activeFile);
    if (changed) {
      new import_obsidian2.Notice("Tables formatted in active file.");
      return;
    }
    new import_obsidian2.Notice("No table changes were needed.");
  }
  promptFormatAllFiles() {
    const files = this.app.vault.getMarkdownFiles();
    if (files.length === 0) {
      new import_obsidian2.Notice("No Markdown files to format.");
      return;
    }
    new ConfirmFormatAllModal(this.app, files.length, () => {
      void this.formatAllFiles();
    }).open();
  }
  async formatAllFiles() {
    const files = this.app.vault.getMarkdownFiles();
    if (files.length === 0) {
      new import_obsidian2.Notice("No Markdown files to format.");
      return;
    }
    let changed = 0;
    let failed = 0;
    for (const file of files) {
      try {
        if (await this.formatFile(file)) {
          changed += 1;
        }
      } catch (error) {
        failed += 1;
        console.error("table-formatter: failed to format", file.path, error);
      }
    }
    const base = `Formatted tables in ${changed} of ${files.length} files.`;
    new import_obsidian2.Notice(failed > 0 ? `${base} ${failed} could not be processed.` : base);
  }
  async formatFile(file, protectSelections = false) {
    if (this.processingFiles.has(file.path)) {
      return false;
    }
    try {
      this.processingFiles.add(file.path);
      const activeEditingView = this.getActiveEditingView(file);
      if (activeEditingView) {
        return this.formatThroughEditor(activeEditingView, protectSelections);
      }
      const content = await this.app.vault.cachedRead(file);
      const formatted = formatMarkdownTables(content, this.settings);
      if (formatted === content) {
        return false;
      }
      await this.app.vault.process(file, () => formatted);
    } catch (error) {
      console.error("table-formatter-on-save: failed to format table", error);
      new import_obsidian2.Notice("Table formatting failed. Check console for details.");
      return false;
    } finally {
      this.processingFiles.delete(file.path);
    }
    return true;
  }
  formatThroughEditor(view, protectSelections) {
    const editor = view.editor;
    const content = editor.getValue();
    const formatted = formatMarkdownTables(content, this.settings);
    if (formatted === content) {
      return false;
    }
    const sourceLines = content.split("\n");
    const formattedLines = formatted.split("\n");
    if (sourceLines.length !== formattedLines.length) {
      editor.setValue(formatted);
      return true;
    }
    const selections = editor.listSelections().map((selection) => ({
      anchor: selection.anchor,
      head: selection.head
    }));
    const scroll = editor.getScrollInfo();
    const protectedLines = protectSelections ? this.tableLinesTouchedBySelections(selections, sourceLines) : /* @__PURE__ */ new Set();
    const changes = [];
    let deferred = false;
    for (let line = 0; line < sourceLines.length; line += 1) {
      if (sourceLines[line] === formattedLines[line]) {
        continue;
      }
      if (protectedLines.has(line)) {
        deferred = true;
        continue;
      }
      changes.push({
        from: { line, ch: 0 },
        to: { line, ch: sourceLines[line].length },
        text: formattedLines[line]
      });
    }
    if (changes.length > 0) {
      editor.transaction({ changes });
      if (protectSelections) {
        editor.scrollTo(scroll.left, scroll.top);
      } else {
        editor.setSelections(selections.map((selection) => ({
          anchor: this.mapEditorPosition(content, formatted, selection.anchor),
          head: this.mapEditorPosition(content, formatted, selection.head)
        })), 0);
        editor.scrollTo(scroll.left, scroll.top);
      }
    }
    if (deferred && view.file) {
      this.scheduleModifyFormat(view.file);
    }
    return changes.length > 0;
  }
  // Returns the indexes of all lines belonging to a table block that a
  // selection touches. Blocks are found by expanding from the selection
  // over contiguous table-looking lines.
  tableLinesTouchedBySelections(selections, sourceLines) {
    const protectedLines = /* @__PURE__ */ new Set();
    for (const selection of selections) {
      const first = Math.min(selection.anchor.line, selection.head.line);
      const last = Math.max(selection.anchor.line, selection.head.line);
      let start = first;
      if (looksLikeTableRow(sourceLines[start] ?? "")) {
        while (start > 0 && looksLikeTableRow(sourceLines[start - 1])) {
          start -= 1;
        }
      }
      let end = last;
      if (looksLikeTableRow(sourceLines[end] ?? "")) {
        while (end + 1 < sourceLines.length && looksLikeTableRow(sourceLines[end + 1])) {
          end += 1;
        }
      }
      for (let line = start; line <= end; line += 1) {
        protectedLines.add(line);
      }
    }
    return protectedLines;
  }
  getActiveEditingView(file) {
    const activeView = this.app.workspace.getActiveViewOfType(import_obsidian2.MarkdownView);
    if (!activeView || activeView.file?.path !== file.path || activeView.getMode() !== "source") {
      return null;
    }
    return activeView;
  }
  mapEditorPosition(sourceContent, formattedContent, position) {
    const sourceLines = sourceContent.split(/\r?\n/);
    const formattedLines = formattedContent.split(/\r?\n/);
    const line = Math.max(0, Math.min(position.line, formattedLines.length - 1));
    const sourceLine = sourceLines[line] ?? "";
    const formattedLine = formattedLines[line] ?? "";
    const fallbackCh = this.clampCursorPosition(position.ch, formattedLine.length);
    if (!looksLikeTableRow(sourceLine) || !looksLikeTableRow(formattedLine)) {
      return {
        line,
        ch: fallbackCh
      };
    }
    const mappedCh = this.mapTableRowCh(sourceLine, formattedLine, position.ch);
    return {
      line,
      ch: this.clampCursorPosition(mappedCh, formattedLine.length)
    };
  }
  clampCursorPosition(mappedCh, lineLength) {
    if (lineLength <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(mappedCh, lineLength));
  }
  mapTableRowCh(sourceLine, formattedLine, sourceCh) {
    const sourceNormalized = this.normalizeTableLine(sourceLine);
    const formattedNormalized = this.normalizeTableLine(formattedLine);
    const sourceLayout = parseRowLayout(sourceNormalized.text);
    const formattedLayout = parseRowLayout(formattedNormalized.text);
    if (!sourceLayout || !formattedLayout || sourceLayout.cells.length !== formattedLayout.cells.length) {
      return sourceCh;
    }
    const sourceColumn = Math.max(0, Math.min(sourceCh - sourceNormalized.rawOffset, sourceNormalized.text.length));
    const cellIndex = sourceLayout.cells.findIndex((cell) => sourceColumn >= cell.start && sourceColumn <= cell.end);
    if (cellIndex < 0) {
      return sourceCh;
    }
    const sourceCell = sourceLayout.cells[cellIndex];
    const formattedCell = formattedLayout.cells[cellIndex];
    const sourceLeadingSpaces = Math.max(0, sourceCell.contentStart - sourceCell.start);
    const sourceContentEnd = sourceCell.contentStart + sourceCell.contentLength;
    const sourceTrailingSpaces = Math.max(0, sourceCell.end - sourceContentEnd);
    const formattedLeadingSpaces = Math.max(0, formattedCell.contentStart - formattedCell.start);
    const formattedContentEnd = formattedCell.contentStart + formattedCell.contentLength;
    const formattedTrailingSpaces = Math.max(0, formattedCell.end - formattedContentEnd);
    if (sourceColumn < sourceCell.contentStart) {
      const offsetWithinLeading = Math.min(sourceColumn - sourceCell.start, sourceLeadingSpaces);
      return formattedNormalized.rawOffset + formattedCell.start + Math.min(offsetWithinLeading, formattedLeadingSpaces);
    }
    if (sourceColumn <= sourceContentEnd) {
      const offsetWithinContent = Math.min(sourceColumn - sourceCell.contentStart, sourceCell.contentLength);
      return formattedNormalized.rawOffset + formattedCell.contentStart + Math.min(offsetWithinContent, formattedCell.contentLength);
    }
    const offsetWithinTrailing = Math.min(sourceColumn - sourceContentEnd, sourceTrailingSpaces);
    return formattedNormalized.rawOffset + formattedContentEnd + Math.min(offsetWithinTrailing, formattedTrailingSpaces);
  }
  normalizeTableLine(line) {
    const prefixLength = getBlockquotePrefix(line).length;
    const withoutPrefix = line.slice(prefixLength);
    const trimStartLength = withoutPrefix.length - withoutPrefix.trimStart().length;
    return {
      text: withoutPrefix.trim(),
      rawOffset: prefixLength + trimStartLength
    };
  }
  async loadSettings() {
    const data = await this.loadData();
    const loaded = isRecord(data) ? data : {};
    const paddingSpaces = Number.isInteger(loaded.paddingSpaces) && loaded.paddingSpaces >= 0 ? loaded.paddingSpaces : null;
    const dashCount = Number.isInteger(loaded.dashCount) && loaded.dashCount >= 1 ? loaded.dashCount : null;
    const editingAssistEnabled = typeof loaded.editingAssistEnabled === "boolean" ? loaded.editingAssistEnabled : DEFAULT_SETTINGS.editingAssistEnabled;
    const modifyFormatDelaySeconds = Number.isInteger(loaded.modifyFormatDelaySeconds) && loaded.modifyFormatDelaySeconds >= 1 ? loaded.modifyFormatDelaySeconds : DEFAULT_SETTINGS.modifyFormatDelaySeconds;
    const tableIndentFormatMode = loaded.tableIndentFormatMode === "preserve" || loaded.tableIndentFormatMode === "remove" ? loaded.tableIndentFormatMode : DEFAULT_SETTINGS.tableIndentFormatMode;
    const emptyCellFormatMode = loaded.emptyCellFormatMode === "pad" || loaded.emptyCellFormatMode === "single" ? loaded.emptyCellFormatMode : DEFAULT_SETTINGS.emptyCellFormatMode;
    const indentedTablePreviewEnabled = typeof loaded.indentedTablePreviewEnabled === "boolean" ? loaded.indentedTablePreviewEnabled : DEFAULT_SETTINGS.indentedTablePreviewEnabled;
    const tableIndentWithTabEnabled = typeof loaded.tableIndentWithTabEnabled === "boolean" ? loaded.tableIndentWithTabEnabled : DEFAULT_SETTINGS.tableIndentWithTabEnabled;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...loaded,
      paddingSpaces,
      dashCount,
      editingAssistEnabled,
      modifyFormatDelaySeconds,
      tableIndentFormatMode,
      emptyCellFormatMode,
      indentedTablePreviewEnabled,
      tableIndentWithTabEnabled
    };
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  async setIndentedTablePreviewEnabled(enabled) {
    if (enabled === this.settings.indentedTablePreviewEnabled) {
      return;
    }
    this.settings.indentedTablePreviewEnabled = enabled;
    this.indentedPreviewExtensions.splice(
      0,
      this.indentedPreviewExtensions.length,
      ...enabled ? [this.indentedPreviewExtension] : []
    );
    this.app.workspace.updateOptions();
    await this.saveSettings();
  }
  async setTableIndentWithTabEnabled(enabled) {
    if (enabled === this.settings.tableIndentWithTabEnabled) {
      return;
    }
    this.settings.tableIndentWithTabEnabled = enabled;
    this.tableIndentExtensions.splice(
      0,
      this.tableIndentExtensions.length,
      ...enabled ? [this.tableIndentExtension] : []
    );
    this.app.workspace.updateOptions();
    await this.saveSettings();
  }
  refreshToggleRibbonButton() {
    const enabled = this.settings.editingAssistEnabled;
    const label = enabled ? "Disable auto-format and focus control while editing" : "Enable auto-format and focus control while editing";
    if (this.toggleRibbonEl) {
      this.toggleRibbonEl.setAttribute("aria-label", label);
      this.toggleRibbonEl.classList.toggle("is-active", enabled);
    }
    if (this.toggleStatusBarEl) {
      this.toggleStatusBarEl.setAttribute("aria-label", label);
      this.toggleStatusBarEl.setText(`Table Formatter: ${enabled ? "ON" : "OFF"}`);
    }
  }
  async toggleEditingAssist() {
    this.settings.editingAssistEnabled = !this.settings.editingAssistEnabled;
    await this.saveSettings();
    this.refreshToggleRibbonButton();
    new import_obsidian2.Notice(this.settings.editingAssistEnabled ? "Auto-format and focus control enabled while editing." : "Auto-format and focus control disabled while editing.");
  }
};
var TableFormatterSettingTab = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  getSettingDefinitions() {
    return [
      {
        name: "Padding spaces",
        desc: "Set the number of spaces around each cell. Leave blank for auto (single space).",
        control: {
          type: "text",
          key: "paddingSpaces",
          placeholder: "blank or 0+",
          defaultValue: "",
          validate: (value) => {
            const trimmed = value.trim();
            if (trimmed === "") {
              return;
            }
            const parsed = Number(trimmed);
            if (!Number.isInteger(parsed) || parsed < 0) {
              return "Padding spaces must be an integer >= 0 or blank.";
            }
          }
        }
      },
      {
        name: "Table border dash count",
        desc: "Number of hyphens for each delimiter cell in the table separator row. Leave blank for auto.",
        control: {
          type: "text",
          key: "dashCount",
          placeholder: "blank or 1+",
          defaultValue: "",
          validate: (value) => {
            const trimmed = value.trim();
            if (trimmed === "") {
              return;
            }
            const parsed = Number(trimmed);
            if (!Number.isInteger(parsed) || parsed < 1) {
              return "Dash count must be an integer >= 1 or blank.";
            }
          }
        }
      },
      {
        name: "Auto-format delay",
        desc: "Seconds to wait after the last change before tables are auto-formatted. Longer values interfere less while typing.",
        control: {
          type: "text",
          key: "modifyFormatDelaySeconds",
          placeholder: String(DEFAULT_SETTINGS.modifyFormatDelaySeconds),
          defaultValue: String(DEFAULT_SETTINGS.modifyFormatDelaySeconds),
          validate: (value) => {
            const trimmed = value.trim();
            if (trimmed === "") {
              return;
            }
            const parsed = Number(trimmed);
            if (!Number.isInteger(parsed) || parsed < 1) {
              return "Auto-format delay must be an integer >= 1 or blank.";
            }
          }
        }
      },
      {
        name: "Enable auto-format and focus control while editing",
        desc: "Controls modify-triggered table formatting while editing in Live Preview or Source mode.",
        control: {
          type: "toggle",
          key: "editingAssistEnabled",
          defaultValue: DEFAULT_SETTINGS.editingAssistEnabled
        }
      },
      {
        name: "Render indented tables in Live Preview",
        desc: "Render tables nested under list items in Live Preview. This does not control automatic formatting.",
        control: {
          type: "toggle",
          key: "indentedTablePreviewEnabled",
          defaultValue: DEFAULT_SETTINGS.indentedTablePreviewEnabled
        }
      },
      {
        name: "Indent selected tables with Tab",
        desc: "Use Tab and Shift+Tab to indent or outdent selected table lines. When disabled, Obsidian handles these keys.",
        control: {
          type: "toggle",
          key: "tableIndentWithTabEnabled",
          defaultValue: DEFAULT_SETTINGS.tableIndentWithTabEnabled
        }
      },
      {
        name: "Table indentation formatting",
        desc: "Choose whether table indentation should be preserved or removed during formatting.",
        control: {
          type: "dropdown",
          key: "tableIndentFormatMode",
          defaultValue: DEFAULT_SETTINGS.tableIndentFormatMode,
          options: {
            preserve: "Preserve table indentation",
            remove: "Remove table indentation"
          }
        }
      },
      {
        name: "Empty cell formatting",
        desc: "Choose how an empty cell is padded. Padded keeps one space on each side, giving two spaces. Single space emits one space, which is what markdownlint's MD060 rule expects.",
        control: {
          type: "dropdown",
          key: "emptyCellFormatMode",
          defaultValue: DEFAULT_SETTINGS.emptyCellFormatMode,
          options: {
            pad: 'Padded, "|  |"',
            single: 'Single space, "| |"'
          }
        }
      }
    ];
  }
  getControlValue(key) {
    switch (key) {
      case "paddingSpaces":
        return this.plugin.settings.paddingSpaces === null ? "" : String(this.plugin.settings.paddingSpaces);
      case "dashCount":
        return this.plugin.settings.dashCount === null ? "" : String(this.plugin.settings.dashCount);
      case "modifyFormatDelaySeconds":
        return String(this.plugin.settings.modifyFormatDelaySeconds);
      case "indentedTablePreviewEnabled":
        return this.plugin.settings.indentedTablePreviewEnabled;
      case "tableIndentWithTabEnabled":
        return this.plugin.settings.tableIndentWithTabEnabled;
      case "tableIndentFormatMode":
        return this.plugin.settings.tableIndentFormatMode;
      case "emptyCellFormatMode":
        return this.plugin.settings.emptyCellFormatMode;
      default:
        return void 0;
    }
  }
  async setControlValue(key, value) {
    switch (key) {
      case "paddingSpaces": {
        const trimmed = String(value).trim();
        if (trimmed === "") {
          this.plugin.settings.paddingSpaces = null;
        } else {
          const parsed = Number(trimmed);
          if (!Number.isInteger(parsed) || parsed < 0) {
            return;
          }
          this.plugin.settings.paddingSpaces = parsed;
        }
        await this.plugin.saveSettings();
        return;
      }
      case "dashCount": {
        const trimmed = String(value).trim();
        if (trimmed === "") {
          this.plugin.settings.dashCount = null;
        } else {
          const parsed = Number(trimmed);
          if (!Number.isInteger(parsed) || parsed < 1) {
            return;
          }
          this.plugin.settings.dashCount = parsed;
        }
        await this.plugin.saveSettings();
        return;
      }
      case "modifyFormatDelaySeconds": {
        const trimmed = String(value).trim();
        if (trimmed === "") {
          this.plugin.settings.modifyFormatDelaySeconds = DEFAULT_SETTINGS.modifyFormatDelaySeconds;
        } else {
          const parsed = Number(trimmed);
          if (!Number.isInteger(parsed) || parsed < 1) {
            return;
          }
          this.plugin.settings.modifyFormatDelaySeconds = parsed;
        }
        await this.plugin.saveSettings();
        return;
      }
      case "editingAssistEnabled":
        this.plugin.settings.editingAssistEnabled = Boolean(value);
        await this.plugin.saveSettings();
        this.plugin.refreshToggleRibbonButton();
        return;
      case "indentedTablePreviewEnabled":
        if (typeof value !== "boolean") {
          throw new TypeError("Indented table preview setting must be a boolean.");
        }
        await this.plugin.setIndentedTablePreviewEnabled(value);
        return;
      case "tableIndentWithTabEnabled":
        if (typeof value !== "boolean") {
          throw new TypeError("Table indentation with Tab setting must be a boolean.");
        }
        await this.plugin.setTableIndentWithTabEnabled(value);
        return;
      case "tableIndentFormatMode": {
        const mode = value === "preserve" ? "preserve" : "remove";
        this.plugin.settings.tableIndentFormatMode = mode;
        await this.plugin.saveSettings();
        return;
      }
      case "emptyCellFormatMode": {
        const mode = value === "single" ? "single" : "pad";
        this.plugin.settings.emptyCellFormatMode = mode;
        await this.plugin.saveSettings();
        return;
      }
      default:
        return;
    }
  }
  display() {
    try {
      const { containerEl } = this;
      containerEl.empty();
      new import_obsidian2.Setting(containerEl).setName("Padding spaces").setDesc("Set the number of spaces around each cell. Leave blank for auto (single space).").addText((text) => {
        text.setPlaceholder("blank or 0+").setValue(this.plugin.settings.paddingSpaces === null ? "" : String(this.plugin.settings.paddingSpaces)).onChange(async (value) => {
          const trimmed = value.trim();
          if (trimmed === "") {
            this.plugin.settings.paddingSpaces = null;
            await this.plugin.saveSettings();
            return;
          }
          const parsed = Number(trimmed);
          if (!Number.isInteger(parsed) || parsed < 0) {
            new import_obsidian2.Notice("Padding spaces must be an integer >= 0 or blank.");
            text.setValue(this.plugin.settings.paddingSpaces === null ? "" : String(this.plugin.settings.paddingSpaces));
            return;
          }
          this.plugin.settings.paddingSpaces = parsed;
          await this.plugin.saveSettings();
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Table border dash count").setDesc("Number of hyphens for each delimiter cell in the table separator row. Leave blank for auto.").addText((text) => {
        text.setPlaceholder("blank or 1+").setValue(this.plugin.settings.dashCount === null ? "" : String(this.plugin.settings.dashCount)).onChange(async (value) => {
          const trimmed = value.trim();
          if (trimmed === "") {
            this.plugin.settings.dashCount = null;
            await this.plugin.saveSettings();
            return;
          }
          const parsed = Number(trimmed);
          if (!Number.isInteger(parsed) || parsed < 1) {
            new import_obsidian2.Notice("Dash count must be an integer >= 1 or blank.");
            text.setValue(this.plugin.settings.dashCount === null ? "" : String(this.plugin.settings.dashCount));
            return;
          }
          this.plugin.settings.dashCount = parsed;
          await this.plugin.saveSettings();
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Auto-format delay").setDesc("Seconds to wait after the last change before tables are auto-formatted. Longer values interfere less while typing.").addText((text) => {
        text.setPlaceholder(String(DEFAULT_SETTINGS.modifyFormatDelaySeconds)).setValue(String(this.plugin.settings.modifyFormatDelaySeconds)).onChange(async (value) => {
          const trimmed = value.trim();
          if (trimmed === "") {
            this.plugin.settings.modifyFormatDelaySeconds = DEFAULT_SETTINGS.modifyFormatDelaySeconds;
            await this.plugin.saveSettings();
            return;
          }
          const parsed = Number(trimmed);
          if (!Number.isInteger(parsed) || parsed < 1) {
            new import_obsidian2.Notice("Auto-format delay must be an integer >= 1 or blank.");
            text.setValue(String(this.plugin.settings.modifyFormatDelaySeconds));
            return;
          }
          this.plugin.settings.modifyFormatDelaySeconds = parsed;
          await this.plugin.saveSettings();
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Enable auto-format and focus control while editing").setDesc("Controls modify-triggered table formatting while editing in Live Preview or Source mode.").addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.editingAssistEnabled).onChange(async (value) => {
          this.plugin.settings.editingAssistEnabled = value;
          await this.plugin.saveSettings();
          this.plugin.refreshToggleRibbonButton();
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Render indented tables in Live Preview").setDesc("Render tables nested under list items in Live Preview. This does not control automatic formatting.").addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.indentedTablePreviewEnabled).onChange(async (value) => {
          await this.plugin.setIndentedTablePreviewEnabled(value);
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Indent selected tables with Tab").setDesc("Use Tab and Shift+Tab to indent or outdent selected table lines. When disabled, Obsidian handles these keys.").addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.tableIndentWithTabEnabled).onChange(async (value) => {
          await this.plugin.setTableIndentWithTabEnabled(value);
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Table indentation formatting").setDesc("Choose whether table indentation should be preserved or removed during formatting.").addDropdown((dropdown) => {
        dropdown.addOption("preserve", "Preserve table indentation").addOption("remove", "Remove table indentation").setValue(this.plugin.settings.tableIndentFormatMode).onChange(async (value) => {
          this.plugin.settings.tableIndentFormatMode = value === "preserve" ? "preserve" : "remove";
          await this.plugin.saveSettings();
        });
      });
      new import_obsidian2.Setting(containerEl).setName("Empty cell formatting").setDesc(
        "Choose how an empty cell is padded. Padded keeps one space on each side, giving two spaces. Single space emits one space, which is what markdownlint's MD060 rule expects."
      ).addDropdown((dropdown) => {
        dropdown.addOption("pad", 'Padded, "|  |"').addOption("single", 'Single space, "| |"').setValue(this.plugin.settings.emptyCellFormatMode).onChange(async (value) => {
          this.plugin.settings.emptyCellFormatMode = value === "single" ? "single" : "pad";
          await this.plugin.saveSettings();
        });
      });
    } catch (error) {
      console.error("Error displaying settings:", error);
    }
  }
};
var ConfirmFormatAllModal = class extends import_obsidian2.Modal {
  constructor(app, fileCount, onConfirm) {
    super(app);
    this.fileCount = fileCount;
    this.onConfirm = onConfirm;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "Format tables in all files" });
    contentEl.createEl("p", {
      text: `This rewrites Markdown tables in ${this.fileCount} files across the vault. It cannot be undone in one step, so make sure your vault is backed up or under version control.`
    });
    const buttons = contentEl.createDiv({ cls: "modal-button-container" });
    const confirmButton = buttons.createEl("button", { text: "Format all files", cls: "mod-cta" });
    confirmButton.addEventListener("click", () => {
      this.close();
      this.onConfirm();
    });
    const cancelButton = buttons.createEl("button", { text: "Cancel" });
    cancelButton.addEventListener("click", () => {
      this.close();
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
