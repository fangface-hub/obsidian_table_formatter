import { strict as assert } from "node:assert";
import { test } from "node:test";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import { WidgetType } from "@codemirror/view";

import { DEFAULT_SETTINGS, formatMarkdownTables, TableFormatterSettings } from "../tableFormatter";
import { indentedTableDecorations } from "../indentedTableDecorations";
import { findIndentedTables } from "../indentedTables";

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
