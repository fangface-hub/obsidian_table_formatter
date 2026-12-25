import { strict as assert } from "node:assert";
import { test } from "node:test";

import { DEFAULT_SETTINGS, formatMarkdownTables, TableFormatterSettings } from "../tableFormatter";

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
