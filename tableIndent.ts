import { EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { findTablesForIndentation } from "./indentedTables";

type IndentEditor = { exec(command: "indentMore" | "indentLess"): void };

export function indentSelectedTable(
  view: EditorView,
  outdent: boolean,
  getEditor: (state: EditorState) => IndentEditor | undefined
): boolean {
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
  if (selection.from !== start.from || (!endsAtNextLine && selection.to !== last.to)) {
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
  const newEnd = endsAtNextLine
    ? view.state.doc.line(last.number + 1).from
    : view.state.doc.line(last.number).to;
  view.dispatch({
    selection: selection.anchor <= selection.head
      ? { anchor: newStart, head: newEnd }
      : { anchor: newEnd, head: newStart }
  });
  return true;
}

export function tableIndentKeymap(getEditor: (state: EditorState) => IndentEditor | undefined) {
  return Prec.highest(keymap.of([
    {
      key: "Tab",
      run: (view) => indentSelectedTable(view, false, getEditor),
      shift: (view) => indentSelectedTable(view, true, getEditor)
    }
  ]));
}
