import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { test } from "node:test";
import { EditorSelection, EditorState, Extension, StateEffect, StateField, TransactionSpec } from "@codemirror/state";
import { EditorView, keymap, WidgetType } from "@codemirror/view";

import { DEFAULT_SETTINGS, formatMarkdownTables, TableFormatterSettings } from "../tableFormatter";
import { indentedTableDecorations } from "../indentedTableDecorations";
import { findIndentedTables, getIndentedTableCellPosition } from "../indentedTables";
import { indentSelectedTable, tableIndentKeymap } from "../tableIndent";

const AUTO: TableFormatterSettings = {
  ...DEFAULT_SETTINGS,
  paddingSpaces: null,
  dashCount: null
};

function format(input: string, settings: TableFormatterSettings = AUTO): string {
  return formatMarkdownTables(input, settings);
}

test("left alignment is preserved", () => {
  const input = ["| H |", "| :- |", "| x |"].join("\n");
  const expected = ["| H |", "| :--- |", "| x |"].join("\n");
  assert.equal(format(input), expected);
});

test("right alignment is preserved", () => {
  const input = ["| H |", "| -------: |", "| x |"].join("\n");
  const expected = ["| H |", "| ---: |", "| x |"].join("\n");
  assert.equal(format(input), expected);
});

test("center alignment is preserved", () => {
  const input = ["| H |", "| :-: |", "| x |"].join("\n");
  const expected = ["| H |", "| :---: |", "| x |"].join("\n");
  assert.equal(format(input), expected);
});

test("mixed alignments in the same row are preserved independently", () => {
  const input = ["| A | B | C |", "| :- | -------: | :-: |", "| a | b | c |"].join("\n");
  const expected = ["| A | B | C |", "| :--- | ---: | :---: |", "| a | b | c |"].join("\n");
  assert.equal(format(input), expected);
});

test("no alignment markers in input means no markers in output", () => {
  const input = ["| A | B |", "| - | --------- |", "| a | b |"].join("\n");
  const expected = ["| A | B |", "| --- | --- |", "| a | b |"].join("\n");
  assert.equal(format(input), expected);
});

test("extra columns added during formatting default to no alignment", () => {
  const input = ["| A | B |", "| :- | -: |", "| a | b | c |"].join("\n");
  const expected = ["| A | B |  |", "| :--- | ---: | --- |", "| a | b | c |"].join("\n");
  assert.equal(format(input), expected);
});

test("formatting never changes the number of lines", () => {
  const input = [
    "# Heading",
    "",
    "| A | B |",
    "|-|-------|",
    "| a | b |",
    "",
    "```",
    "| not | a | table |",
    "```",
    "",
    "> | Q | R |",
    "> | - | - |",
    "> | q | r |",
    "",
    "plain text"
  ].join("\n");
  const output = format(input);
  assert.equal(output.split("\n").length, input.split("\n").length);
});

test("dash count sets the number of hyphens and colons are added on top", () => {
  const settings: TableFormatterSettings = { ...AUTO, paddingSpaces: null, dashCount: 5 };
  const input = ["| A | B | C |", "| :--- | ---: | :---: |", "| a | b | c |"].join("\n");
  const expected = ["| A | B | C |", "| :----- | -----: | :-----: |", "| a | b | c |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("preserve mode formats indented tables without removing their indentation", () => {
  const settings: TableFormatterSettings = { ...AUTO, tableIndentFormatMode: "preserve" };
  const input = ["  | A | B |", "  | - | --- |", "  | a | b |"].join("\n");
  const expected = ["  | A | B |", "  | --- | --- |", "  | a | b |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("preserve mode formats indented tables inside blockquotes", () => {
  const settings: TableFormatterSettings = { ...AUTO, tableIndentFormatMode: "preserve" };
  const input = [">   | A | B |", ">   | - | --- |", ">   | a | b |"].join("\n");
  const expected = [">   | A | B |", ">   | --- | --- |", ">   | a | b |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("preserve mode formats tables indented under list items", () => {
  const settings: TableFormatterSettings = { ...AUTO, tableIndentFormatMode: "preserve" };
  const input = [
    "- インデントテーブル",
    "  ",
    "  | 列1 | 列2 |",
    "  | --- | --- |",
    "  | aaaaaaaaaaa | aaaaaaaaaaaaaaaaaaaa |",
    "  | aaaaaa | bbbbbbbbb               |"
  ].join("\n");
  const expected = [
    "- インデントテーブル",
    "  ",
    "  | 列1 | 列2 |",
    "  | ----------- | -------------------- |",
    "  | aaaaaaaaaaa | aaaaaaaaaaaaaaaaaaaa |",
    "  | aaaaaa | bbbbbbbbb |"
  ].join("\n");
  assert.equal(format(input, settings), expected);
});

test("remove mode keeps current behavior for indented tables", () => {
  const settings: TableFormatterSettings = { ...AUTO, tableIndentFormatMode: "remove" };
  const input = ["  | A | B |", "  | - | --- |", "  | a | b |"].join("\n");
  const expected = ["| A | B |", "| --- | --- |", "| a | b |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("escaped pipes inside wiki links and embeds are not treated as column separators", () => {
  const input = [
    "First column | Second column",
    "-- | --",
    "[[Basic formatting syntax\\|Markdown syntax]] | ![[Engelbart.jpg\\|200]]"
  ].join("\n");
  const expected = [
    "| First column | Second column |",
    "| -------------------------------------------- | ----------------------- |",
    "| [[Basic formatting syntax\\|Markdown syntax]] | ![[Engelbart.jpg\\|200]] |"
  ].join("\n");
  assert.equal(format(input), expected);
});

test("empty cells keep both padding spaces by default", () => {
  const input = ["|  |  |", "| :- | :- |", "| a | b |"].join("\n");
  const expected = ["|  |  |", "| :--- | :--- |", "| a | b |"].join("\n");
  assert.equal(format(input), expected);
});

test("single mode emits one space for an empty cell and keeps padding elsewhere", () => {
  const settings: TableFormatterSettings = { ...AUTO, emptyCellFormatMode: "single" };
  const input = ["|  |  |", "| :- | :- |", "| a | b |"].join("\n");
  const expected = ["| | |", "| :--- | :--- |", "| a | b |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("single mode collapses only the empty cells of a mixed row", () => {
  const settings: TableFormatterSettings = { ...AUTO, emptyCellFormatMode: "single" };
  const input = ["| A | B |", "| - | - |", "| a |  |"].join("\n");
  const expected = ["| A | B |", "| --- | --- |", "| a | |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("single mode leaves the delimiter row untouched", () => {
  const settings: TableFormatterSettings = { ...AUTO, emptyCellFormatMode: "single" };
  const input = ["|  |  |", "| --- | --- |", "|  | b |"].join("\n");
  const formatted = format(input, settings);
  assert.equal(formatted.split("\n")[1], "| --- | --- |");
});

test("single mode applies to a fixed padding width", () => {
  const settings: TableFormatterSettings = {
    ...AUTO,
    paddingSpaces: 2,
    dashCount: 3,
    emptyCellFormatMode: "single"
  };
  const input = ["| A | B |", "| - | - |", "| a |  |"].join("\n");
  const expected = ["|  A  |  B  |", "|  ---  |  ---  |", "|  a  | |"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("single mode does not add padding when paddingSpaces is zero", () => {
  const settings: TableFormatterSettings = {
    ...AUTO,
    paddingSpaces: 0,
    dashCount: 3,
    emptyCellFormatMode: "single"
  };
  const input = ["| A | B |", "| - | - |", "| a |  |"].join("\n");
  const expected = ["|A|B|", "|---|---|", "|a||"].join("\n");
  assert.equal(format(input, settings), expected);
});

test("finds a table under a list item and removes indentation only from its rendered source", () => {
  const lines = [
    "- item",
    "",
    "  | A | B |",
    "  | --- | --- |",
    "  | a | b |",
    "",
    "outside"
  ];
  assert.deepEqual(findIndentedTables(lines), [{
    startLine: 2,
    endLine: 4,
    indentation: 2,
    markdown: "| A | B |\n| --- | --- |\n| a | b |"
  }]);
});

test("finds tables in nested ordered lists with tab indentation", () => {
  const lines = [
    "- outer",
    "  1. inner",
    "\t | A |",
    "\t | --- |",
    "\t | a |"
  ];
  assert.deepEqual(findIndentedTables(lines), [{
    startLine: 2,
    endLine: 4,
    indentation: 5,
    markdown: "| A |\n| --- |\n| a |"
  }]);
});

test("does not render frontmatter, fenced code, comments, HTML, or indented code blocks as tables", () => {
  const lines = [
    "---",
    "- metadata",
    "  | A |",
    "  | --- |",
    "---",
    "- item",
    "  ```md",
    "  | A |",
    "  | --- |",
    "  ```",
    "  <!--",
    "  | A |",
    "  | --- |",
    "  -->",
    "      | A |",
    "      | --- |",
    "  <pre>",
    "  | A |",
    "  | --- |",
    "  </pre>",
    "  | B |",
    "  | --- |"
  ];
  assert.deepEqual(findIndentedTables(lines), [{
    startLine: 20,
    endLine: 21,
    indentation: 2,
    markdown: "| B |\n| --- |"
  }]);
});

test("a comment marker inside a fenced block does not hide later tables", () => {
  const lines = [
    "- item",
    "  ```",
    "  <!--",
    "  ```",
    "  | A |",
    "  | --- |"
  ];
  assert.equal(findIndentedTables(lines).length, 1);
});

test("does not render top-level, mismatched, or escaped-only table headers", () => {
  const lines = [
    "| A |",
    "| --- |",
    "- item",
    "  | A | B |",
    "  | --- |",
    "",
    "  A\\|",
    "  ---",
    "",
    "  | A |",
    "  | --- |",
    "  | x |",
    "outside | text"
  ];
  assert.deepEqual(findIndentedTables(lines), [{
    startLine: 9,
    endLine: 11,
    indentation: 2,
    markdown: "| A |\n| --- |\n| x |"
  }]);
});

test("keeps an escaped trailing pipe in a table cell", () => {
  const input = ["| Header |", "| --- |", "value\\|"].join("\n");
  const expected = ["| Header |", "| ------- |", "| value\\| |"].join("\n");
  assert.equal(format(input), expected);
});

test("maps rendered table cells to their source rows and columns", () => {
  const doc = EditorState.create({
    doc: [
      "- item",
      "\t| alpha | beta |",
      "\t| --- | --- |",
      "\t| one\\|two | result |",
      "\t|  | target |",
      "\tleft | right\\|",
      "\t| only |"
    ].join("\n")
  }).doc;
  const table = findIndentedTables(doc.toString().split("\n"))[0];
  const cases: Array<[number, number, string]> = [
    [0, 0, "alpha"],
    [0, 1, "beta"],
    [1, 0, "one\\|two"],
    [1, 1, "result"],
    [2, 1, "target"],
    [3, 0, "left"],
    [3, 1, "right\\|"]
  ];
  for (const [row, column, expected] of cases) {
    const position = getIndentedTableCellPosition(doc, table, row, column);
    assert.ok(position !== null);
    assert.equal(doc.sliceString(position, position + expected.length), expected);
  }
  const emptyCell = getIndentedTableCellPosition(doc, table, 2, 0);
  assert.ok(emptyCell !== null);
  assert.equal(doc.sliceString(emptyCell, emptyCell + 1), "|");
  assert.equal(getIndentedTableCellPosition(doc, table, 4, 1), doc.line(7).to);
  assert.equal(getIndentedTableCellPosition(doc, table, 5, 0), null);
  assert.equal(getIndentedTableCellPosition(doc, table, -1, 0), null);
});

test("live preview renders only tables outside selections and updates with the document and mode", () => {
  const setLivePreview = StateEffect.define<boolean>();
  const livePreview = StateField.define<boolean>({
    create: () => true,
    update(value, transaction) {
      for (const effect of transaction.effects) {
        if (effect.is(setLivePreview)) {
          value = effect.value;
        }
      }
      return value;
    }
  });
  class TestWidget extends WidgetType {
    toDOM(): HTMLElement {
      throw new Error("DOM is not used in this test");
    }
  }
  const preview = indentedTableDecorations(
    (state) => state.field(livePreview),
    () => new TestWidget()
  );
  const doc = "- item\n  | A |\n  | --- |\n  | a |\n\n- item\n  | B |\n  | --- |\n  | b |";
  let state = EditorState.create({ doc, extensions: [livePreview, preview] });
  const ranges = (): Array<[number, number]> => {
    const result: Array<[number, number]> = [];
    state.field(preview).decorations.between(0, state.doc.length, (from, to) => {
      result.push([from, to]);
    });
    return result;
  };
  const first = state.doc.line(2).from;
  const firstEnd = state.doc.line(4).to;
  const second = state.doc.line(7).from;
  const secondEnd = state.doc.line(9).to;
  assert.deepEqual(ranges(), [[first, firstEnd], [second, secondEnd]]);

  state = state.update({ selection: { anchor: first } }).state;
  assert.deepEqual(ranges(), [[second, secondEnd]]);
  state = state.update({ selection: { anchor: first, head: second } }).state;
  assert.deepEqual(ranges(), []);
  state = state.update({ selection: { anchor: 0 } }).state;

  state = state.update({ effects: setLivePreview.of(false) }).state;
  assert.deepEqual(ranges(), []);
  state = state.update({ effects: setLivePreview.of(true) }).state;
  assert.deepEqual(ranges(), [[first, firstEnd], [second, secondEnd]]);

  const delimiter = state.doc.line(3);
  state = state.update({ changes: { from: delimiter.from, to: delimiter.to, insert: "  not a delimiter" } }).state;
  assert.equal(ranges().length, 1);
  assert.equal(state.doc.lineAt(ranges()[0][0]).number, 7);
});

function tableIndentHarness(doc: string, anchor: number, head: number, unit: string) {
  let state = EditorState.create({ doc, selection: { anchor, head } });
  const commands: string[] = [];
  const view = {
    get state() { return state; },
    dispatch(spec: TransactionSpec) { state = state.update(spec).state; }
  } as EditorView;
  const editor = {
    exec(command: "indentMore" | "indentLess"): void {
      commands.push(command);
      const start = state.doc.lineAt(state.selection.main.from).number;
      const end = state.doc.lineAt(state.selection.main.to);
      const last = state.selection.main.to === end.from ? end.number - 1 : end.number;
      const changes = [];
      for (let number = start; number <= last; number += 1) {
        const line = state.doc.line(number);
        const leading = line.text.match(/^[ \t]*/)?.[0] ?? "";
        const remove = command === "indentLess"
          ? leading.startsWith("\t") ? 1 : Math.min(unit.length, leading.length)
          : 0;
        changes.push({ from: line.from, to: line.from + remove, insert: command === "indentMore" ? unit : "" });
      }
      state = state.update({ changes }).state;
    }
  };
  return { view, editor, commands, get state() { return state; } };
}

test("selected table indent and outdent use editor commands and keep the whole selection", () => {
  const doc = "- item\n  | A |\n  | --- |\n  | a |\nafter";
  const start = doc.indexOf("  | A |");
  const end = doc.indexOf("after");
  const harness = tableIndentHarness(doc, end, start, "\t");
  const getEditor = () => harness.editor;
  assert.equal(indentSelectedTable(harness.view, false, getEditor), true);
  assert.equal(harness.state.doc.toString(), "- item\n\t  | A |\n\t  | --- |\n\t  | a |\nafter");
  assert.equal(harness.state.selection.main.anchor, harness.state.doc.line(5).from);
  assert.equal(harness.state.selection.main.head, harness.state.doc.line(2).from);
  assert.equal(indentSelectedTable(harness.view, true, getEditor), true);
  assert.equal(harness.state.doc.toString(), doc);
  assert.deepEqual(harness.commands, ["indentMore", "indentLess"]);
});

test("indent selection works for top-level tables and repeated indentation", () => {
  const doc = "| A |\n| --- |\n| a |";
  const harness = tableIndentHarness(doc, 0, doc.length, "    ");
  const getEditor = () => harness.editor;
  assert.equal(indentSelectedTable(harness.view, false, getEditor), true);
  assert.equal(indentSelectedTable(harness.view, false, getEditor), true);
  assert.equal(harness.state.doc.line(1).text, "        | A |");
  assert.equal(indentSelectedTable(harness.view, true, getEditor), true);
  assert.equal(indentSelectedTable(harness.view, true, getEditor), true);
  assert.equal(indentSelectedTable(harness.view, true, getEditor), true);
  assert.equal(harness.state.doc.toString(), doc);
});

test("table indentation does not intercept partial selections, code fences, or multiple selections", () => {
  const table = "| A |\n| --- |\n| a |";
  const check = (doc: string, anchor: number, head: number): void => {
    const harness = tableIndentHarness(doc, anchor, head, "  ");
    assert.equal(indentSelectedTable(harness.view, false, () => harness.editor), false);
    assert.deepEqual(harness.commands, []);
  };
  check(table, 0, 0);
  check(table, 1, table.length);
  check(table, 0, table.indexOf("\n| a |"));
  const fenced = "```md\n" + table + "\n```";
  check(fenced, 6, 6 + table.length);
  const harness = tableIndentHarness(table + "\n\n" + table, 0, table.length, "  ");
  const second = table.length + 2;
  harness.view.dispatch({ effects: StateEffect.reconfigure.of([EditorState.allowMultipleSelections.of(true)]) });
  harness.view.dispatch({
    selection: EditorSelection.create([
      EditorSelection.range(0, table.length),
      EditorSelection.range(second, second + table.length)
    ])
  });
  assert.equal(harness.state.selection.ranges.length, 2);
  assert.equal(indentSelectedTable(harness.view, false, () => harness.editor), false);
  const single = tableIndentHarness(table, 0, table.length, "  ");
  assert.equal(indentSelectedTable(single.view, false, () => undefined), false);
  single.view.dispatch({ effects: StateEffect.reconfigure.of([EditorState.readOnly.of(true)]) });
  assert.equal(indentSelectedTable(single.view, false, () => single.editor), false);
});

test("registered Tab keymap delegates indentation in both directions", () => {
  const doc = "| A |\n| --- |\n| a |";
  const harness = tableIndentHarness(doc, 0, doc.length, "  ");
  harness.view.dispatch({
    effects: StateEffect.reconfigure.of([tableIndentKeymap(() => harness.editor)])
  });
  const binding = harness.state.facet(keymap).flat().find((item) => item.key === "Tab");
  assert.ok(binding?.run);
  assert.ok(binding.shift);
  assert.equal(binding.run(harness.view), true);
  assert.equal(binding.shift(harness.view), true);
  assert.equal(harness.state.doc.toString(), doc);
});

test("editor settings update open editors independently and persist across reloads", async () => {
  const livePreview = StateField.define<boolean>({
    create: () => true,
    update: (value) => value
  });
  const editorInfo = StateField.define<null>({
    create: () => null,
    update: (value) => value
  });
  const doc = "- item\n  | A | B |\n  | --- | --- |\n  | a | b |";
  let extensions: Extension = [];
  let editors: EditorState[] = [];
  let savedData: unknown = {};
  let settingsTab: {
    getSettingDefinitions(): Array<{ control?: { key?: string; type?: string } }>;
    getControlValue(key: string): unknown;
    setControlValue(key: string, value: unknown): Promise<void>;
  } | undefined;
  const app = {
    vault: { on: () => ({}) },
    workspace: {
      updateOptions: () => {
        editors = editors.map((state) => state.update({
          effects: StateEffect.reconfigure.of([livePreview, editorInfo, extensions])
        }).state);
      }
    }
  };
  const control = {
    addClass: () => {},
    addEventListener: () => {},
    setAttribute: () => {},
    setText: () => {},
    classList: { toggle: () => {} }
  };
  class MockPlugin {
    app = app;
    loadData(): Promise<unknown> { return Promise.resolve(savedData); }
    saveData(value: unknown): Promise<void> {
      savedData = JSON.parse(JSON.stringify(value));
      return Promise.resolve();
    }
    registerEditorExtension(value: Extension): void { extensions = value; }
    addSettingTab(value: typeof settingsTab): void { settingsTab = value; }
    addRibbonIcon(): typeof control { return control; }
    addStatusBarItem(): typeof control { return control; }
    addCommand(): void {}
    registerEvent(): void {}
  }
  class MockSettingTab {}
  class MockModal {}
  class MockComponent {}
  const obsidian = {
    Plugin: MockPlugin,
    PluginSettingTab: MockSettingTab,
    Modal: MockModal,
    Component: MockComponent,
    editorLivePreviewField: livePreview,
    editorInfoField: editorInfo
  };

  const requireModule = createRequire(__filename);
  const moduleLoader: object = requireModule("node:module");
  const originalLoad: unknown = Reflect.get(moduleLoader, "_load");
  assert.ok(typeof originalLoad === "function");
  Reflect.set(moduleLoader, "_load", function (this: unknown, ...args: unknown[]) {
    return args[0] === "obsidian" ? obsidian : Reflect.apply(originalLoad, this, args);
  });
  let Plugin: new () => {
    onload(): Promise<void>;
    settings: TableFormatterSettings;
  };
  try {
    Plugin = requireModule("../main").default;
  } finally {
    Reflect.set(moduleLoader, "_load", originalLoad);
  }

  const first = new Plugin();
  await first.onload();
  assert.ok(settingsTab);
  const tab = settingsTab;
  editors = [EditorState.create({ doc, extensions: [livePreview, editorInfo, extensions] })];
  editors.push(EditorState.create({ doc, extensions: [livePreview, editorInfo, extensions] }));
  const decorationCount = (state: EditorState): number => state.facet(EditorView.decorations)
    .reduce((count, decoration) => count + (typeof decoration === "function" ? 0 : decoration.size), 0);
  const tabBindingCount = (state: EditorState): number =>
    state.facet(keymap).flat().filter((binding) => binding.key === "Tab").length;
  assert.deepEqual(editors.map(decorationCount), [1, 1]);
  assert.deepEqual(editors.map(tabBindingCount), [1, 1]);
  assert.equal(tab.getControlValue("indentedTablePreviewEnabled"), true);
  assert.equal(tab.getControlValue("tableIndentWithTabEnabled"), true);
  assert.ok(tab.getSettingDefinitions().some((definition) =>
    definition.control?.key === "indentedTablePreviewEnabled" && definition.control.type === "toggle"
  ));
  assert.ok(tab.getSettingDefinitions().some((definition) =>
    definition.control?.key === "tableIndentWithTabEnabled" && definition.control.type === "toggle"
  ));

  await assert.rejects(tab.setControlValue("tableIndentWithTabEnabled", "false"), TypeError);
  await tab.setControlValue("tableIndentWithTabEnabled", false);
  assert.deepEqual(editors.map(tabBindingCount), [0, 0]);
  assert.deepEqual(editors.map(decorationCount), [1, 1]);
  assert.equal(tab.getControlValue("tableIndentWithTabEnabled"), false);
  assert.equal(first.settings.editingAssistEnabled, true);
  assert.deepEqual(savedData, { ...DEFAULT_SETTINGS, tableIndentWithTabEnabled: false });

  await tab.setControlValue("indentedTablePreviewEnabled", false);
  assert.deepEqual(editors.map(decorationCount), [0, 0]);
  assert.deepEqual(editors.map(tabBindingCount), [0, 0]);
  assert.equal(tab.getControlValue("indentedTablePreviewEnabled"), false);
  assert.equal(first.settings.editingAssistEnabled, true);
  assert.deepEqual(savedData, {
    ...DEFAULT_SETTINGS, indentedTablePreviewEnabled: false, tableIndentWithTabEnabled: false
  });

  const reloaded = new Plugin();
  await reloaded.onload();
  assert.equal(reloaded.settings.indentedTablePreviewEnabled, false);
  assert.equal(reloaded.settings.tableIndentWithTabEnabled, false);
  editors = [EditorState.create({ doc, extensions: [livePreview, editorInfo, extensions] })];
  assert.deepEqual(editors.map(decorationCount), [0]);
  assert.deepEqual(editors.map(tabBindingCount), [0]);
  assert.ok(settingsTab);
  await settingsTab.setControlValue("indentedTablePreviewEnabled", true);
  assert.deepEqual(editors.map(decorationCount), [1]);
  assert.deepEqual(editors.map(tabBindingCount), [0]);
  assert.deepEqual(savedData, { ...DEFAULT_SETTINGS, tableIndentWithTabEnabled: false });
  await settingsTab.setControlValue("tableIndentWithTabEnabled", true);
  assert.deepEqual(editors.map(decorationCount), [1]);
  assert.deepEqual(editors.map(tabBindingCount), [1]);
  assert.deepEqual(savedData, { ...DEFAULT_SETTINGS, indentedTablePreviewEnabled: true });

  savedData = { indentedTablePreviewEnabled: "false", tableIndentWithTabEnabled: "false" };
  const invalid = new Plugin();
  await invalid.onload();
  assert.equal(invalid.settings.indentedTablePreviewEnabled, true);
  assert.equal(invalid.settings.tableIndentWithTabEnabled, true);
});
