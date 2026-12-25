import { Extension } from "@codemirror/state";
import { EditorView, WidgetType } from "@codemirror/view";
import { App, Component, editorInfoField, editorLivePreviewField, MarkdownRenderer } from "obsidian";
import { indentedTableDecorations } from "./indentedTableDecorations";
import { getIndentedTableCellPosition, IndentedTable } from "./indentedTables";

const components = new WeakMap<HTMLElement, Component>();

class TableWidget extends WidgetType {
  constructor(
    private app: App,
    private table: IndentedTable,
    private from: number,
    private sourcePath: string
  ) {
    super();
  }

  eq(other: TableWidget): boolean {
    return this.from === other.from &&
      this.sourcePath === other.sourcePath &&
      this.table.startLine === other.table.startLine &&
      this.table.endLine === other.table.endLine &&
      this.table.indentation === other.table.indentation &&
      this.table.markdown === other.table.markdown;
  }

  toDOM(view: EditorView): HTMLElement {
    const element = document.createElement("div");
    element.className = "markdown-rendered";
    element.style.paddingInlineStart = `${this.table.indentation}ch`;
    element.setAttribute("contenteditable", "false");

    const component = new Component();
    component.load();
    components.set(element, component);
    void MarkdownRenderer.render(this.app, this.table.markdown, element, this.sourcePath, component)
      .catch((error: unknown) => {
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
        let cell = event.target.closest<HTMLTableCellElement>("td, th");
        while (cell && cell.closest("table") !== table) {
          cell = cell.closest("table")?.parentElement?.closest<HTMLTableCellElement>("td, th") ?? null;
        }
        if (cell && table && element.contains(cell)) {
          const row = cell.closest<HTMLTableRowElement>("tr");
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

  destroy(element: HTMLElement): void {
    components.get(element)?.unload();
    components.delete(element);
  }
}

export function indentedTablePreview(app: App): Extension {
  return indentedTableDecorations(
    (state) => state.field(editorLivePreviewField, false) ?? false,
    (table, from, state) => new TableWidget(
      app,
      table,
      from,
      state.field(editorInfoField, false)?.file?.path ?? ""
    )
  );
}
