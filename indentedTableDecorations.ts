import { EditorState, RangeSetBuilder, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { findIndentedTables, IndentedTable } from "./indentedTables";

interface PreviewState {
  tables: IndentedTable[];
  decorations: DecorationSet;
  livePreview: boolean;
}

export function indentedTableDecorations(
  isLivePreview: (state: EditorState) => boolean,
  createWidget: (table: IndentedTable, from: number, state: EditorState) => WidgetType
): StateField<PreviewState> {
  function decorate(state: EditorState, tables: IndentedTable[]): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    for (const table of tables) {
      const from = state.doc.line(table.startLine + 1).from;
      const to = state.doc.line(table.endLine + 1).to;
      if (state.selection.ranges.some((selection) => selection.from <= to && selection.to >= from)) {
        continue;
      }
      builder.add(from, to, Decoration.replace({
        block: true,
        widget: createWidget(table, from, state)
      }));
    }
    return builder.finish();
  }

  return StateField.define<PreviewState>({
    create(state) {
      const livePreview = isLivePreview(state);
      const tables = livePreview ? findIndentedTables(state.doc.toString().split("\n")) : [];
      return {
        tables,
        livePreview,
        decorations: livePreview ? decorate(state, tables) : Decoration.none
      };
    },
    update(value, transaction) {
      const state = transaction.state;
      const livePreview = isLivePreview(state);
      if (!transaction.docChanged && !transaction.selection && livePreview === value.livePreview) {
        return value;
      }
      const tables = livePreview
        ? transaction.docChanged || !value.livePreview
          ? findIndentedTables(state.doc.toString().split("\n"))
          : value.tables
        : [];
      return {
        tables,
        livePreview,
        decorations: livePreview ? decorate(state, tables) : Decoration.none
      };
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations)
  });
}
