import { Extension } from "@codemirror/state";
import {
  App,
  EditorChange,
  EditorPosition,
  editorInfoField,
  MarkdownView,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
  TAbstractFile,
  TFile
} from "obsidian";
import {
  DEFAULT_SETTINGS,
  TableFormatterSettings,
  formatMarkdownTables,
  getBlockquotePrefix,
  looksLikeTableRow,
  parseRowLayout
} from "./tableFormatter";
import { indentedTablePreview } from "./indentedTablePreview";
import { tableIndentKeymap } from "./tableIndent";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export default class TableFormatterPlugin extends Plugin {
  settings: TableFormatterSettings = DEFAULT_SETTINGS;
  private processingFiles = new Set<string>();
  private modifyFormatTimers = new Map<string, number>();
  private toggleRibbonEl: HTMLElement | null = null;
  private toggleStatusBarEl: HTMLElement | null = null;
  private readonly indentedPreviewExtension = indentedTablePreview(this.app);
  private readonly indentedPreviewExtensions: Extension[] = [];
  private readonly tableIndentExtension = tableIndentKeymap((state) => state.field(editorInfoField, false)?.editor);
  private readonly tableIndentExtensions: Extension[] = [];

  async onload(): Promise<void> {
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

    // While editing (Live Preview or Source mode), auto-format table edits
    // when editing assist is enabled. The work is debounced so formatting
    // runs between edit bursts instead of on every autosave while typing.
    // Edits Obsidian itself makes to the file (such as re-padding a table
    // edited through the Live Preview table widget) also fire this event,
    // so the formatter always runs after them.
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (!(file instanceof TFile) || file.extension !== "md") {
        return;
      }

      this.scheduleModifyFormat(file);
    }));
  }

  onunload(): void {
    for (const timer of this.modifyFormatTimers.values()) {
      window.clearTimeout(timer);
    }
    this.modifyFormatTimers.clear();
    this.processingFiles.clear();
  }

  private scheduleModifyFormat(file: TFile): void {
    const pending = this.modifyFormatTimers.get(file.path);
    if (pending !== undefined) {
      window.clearTimeout(pending);
    }

    const timer = window.setTimeout(() => {
      this.modifyFormatTimers.delete(file.path);
      void this.formatAfterModify(file);
    }, this.settings.modifyFormatDelaySeconds * 1000);
    this.modifyFormatTimers.set(file.path, timer);
  }

  // Guards run when the debounce fires, not when the modify event arrives,
  // so a mode switch or toggle change during the delay is respected.
  private async formatAfterModify(file: TFile): Promise<void> {
    if (!this.settings.editingAssistEnabled) {
      return;
    }

    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!activeView || activeView.file?.path !== file.path) {
      return;
    }

    // "source" covers Live Preview and raw Source mode; Reading view
    // reports "preview" and is never auto-formatted. The formatter edits
    // the open buffer, which is safe in both editing modes.
    if (activeView.getMode() !== "source") {
      return;
    }

    await this.handleModify(file);
  }

  private async handleModify(file: TAbstractFile): Promise<void> {
    if (!(file instanceof TFile) || file.extension !== "md") {
      return;
    }

    await this.formatFile(file, true);
  }

  private async formatActiveFile(): Promise<void> {
    const activeFile = this.app.workspace.getActiveFile();
    if (!(activeFile instanceof TFile) || activeFile.extension !== "md") {
      new Notice("No active Markdown file.");
      return;
    }

    const changed = await this.formatFile(activeFile);
    if (changed) {
      new Notice("Tables formatted in active file.");
      return;
    }

    new Notice("No table changes were needed.");
  }

  private promptFormatAllFiles(): void {
    const files = this.app.vault.getMarkdownFiles();
    if (files.length === 0) {
      new Notice("No Markdown files to format.");
      return;
    }

    new ConfirmFormatAllModal(this.app, files.length, () => {
      void this.formatAllFiles();
    }).open();
  }

  private async formatAllFiles(): Promise<void> {
    const files = this.app.vault.getMarkdownFiles();
    if (files.length === 0) {
      new Notice("No Markdown files to format.");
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
    new Notice(failed > 0 ? `${base} ${failed} could not be processed.` : base);
  }

  private async formatFile(file: TFile, protectSelections = false): Promise<boolean> {
    if (this.processingFiles.has(file.path)) {
      return false;
    }

    try {
      this.processingFiles.add(file.path);

      // Prefer editing the open buffer: Obsidian then sees a normal edit
      // instead of an external disk change, so there is no "modified
      // externally" popup and the metadata cache stays valid.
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
      new Notice("Table formatting failed. Check console for details.");
      return false;
    } finally {
      this.processingFiles.delete(file.path);
    }

    return true;
  }

  private formatThroughEditor(view: MarkdownView, protectSelections: boolean): boolean {
    const editor = view.editor;
    const content = editor.getValue();
    const formatted = formatMarkdownTables(content, this.settings);

    if (formatted === content) {
      return false;
    }

    const sourceLines = content.split("\n");
    const formattedLines = formatted.split("\n");

    if (sourceLines.length !== formattedLines.length) {
      // Not expected: formatMarkdownTables emits one output line per input
      // line (pinned by a test). Replace the whole buffer as a safety net.
      editor.setValue(formatted);
      return true;
    }

    const selections = editor.listSelections().map((selection) => ({
      anchor: selection.anchor,
      head: selection.head
    }));
    const scroll = editor.getScrollInfo();

    // For modify-triggered runs, tables the cursor or a selection sits in
    // are left alone. Rewriting them makes Live Preview rebuild the table
    // widget, which throws the user out of cell editing and drags the view
    // to the table. Deferred lines are retried once the cursor has moved on.
    const protectedLines = protectSelections
      ? this.tableLinesTouchedBySelections(selections, sourceLines)
      : new Set<number>();

    // Applying the reformat as per-line changes keeps untouched lines in
    // place, so positions outside the changed lines are unaffected.
    const changes: EditorChange[] = [];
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
        // Protected lines were not rewritten and line positions are stable,
        // so the selection is already correct; only the scroll position is
        // pinned in case the edit pulled the view along.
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
  private tableLinesTouchedBySelections(
    selections: Array<{ anchor: EditorPosition; head: EditorPosition }>,
    sourceLines: string[]
  ): Set<number> {
    const protectedLines = new Set<number>();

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

  private getActiveEditingView(file: TFile): MarkdownView | null {
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!activeView || activeView.file?.path !== file.path || activeView.getMode() !== "source") {
      return null;
    }

    return activeView;
  }

  private mapEditorPosition(sourceContent: string, formattedContent: string, position: EditorPosition): EditorPosition {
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

  private clampCursorPosition(mappedCh: number, lineLength: number): number {
    if (lineLength <= 0) {
      return 0;
    }

    return Math.max(0, Math.min(mappedCh, lineLength));
  }

  private mapTableRowCh(sourceLine: string, formattedLine: string, sourceCh: number): number {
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

  private normalizeTableLine(line: string): { text: string; rawOffset: number } {
    const prefixLength = getBlockquotePrefix(line).length;
    const withoutPrefix = line.slice(prefixLength);
    const trimStartLength = withoutPrefix.length - withoutPrefix.trimStart().length;

    return {
      text: withoutPrefix.trim(),
      rawOffset: prefixLength + trimStartLength
    };
  }

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as unknown;
    const loaded = isRecord(data) ? data : {};

    const paddingSpaces = Number.isInteger(loaded.paddingSpaces)
      && (loaded.paddingSpaces as number) >= 0
      ? (loaded.paddingSpaces as number)
      : null;

    const dashCount = Number.isInteger(loaded.dashCount)
      && (loaded.dashCount as number) >= 1
      ? (loaded.dashCount as number)
      : null;

    const editingAssistEnabled = typeof loaded.editingAssistEnabled === "boolean"
      ? loaded.editingAssistEnabled
      : DEFAULT_SETTINGS.editingAssistEnabled;

    const modifyFormatDelaySeconds = Number.isInteger(loaded.modifyFormatDelaySeconds)
      && (loaded.modifyFormatDelaySeconds as number) >= 1
      ? (loaded.modifyFormatDelaySeconds as number)
      : DEFAULT_SETTINGS.modifyFormatDelaySeconds;

    const tableIndentFormatMode = loaded.tableIndentFormatMode === "preserve"
      || loaded.tableIndentFormatMode === "remove"
      ? loaded.tableIndentFormatMode
      : DEFAULT_SETTINGS.tableIndentFormatMode;

    const emptyCellFormatMode = loaded.emptyCellFormatMode === "pad"
      || loaded.emptyCellFormatMode === "single"
      ? loaded.emptyCellFormatMode
      : DEFAULT_SETTINGS.emptyCellFormatMode;

    const indentedTablePreviewEnabled = typeof loaded.indentedTablePreviewEnabled === "boolean"
      ? loaded.indentedTablePreviewEnabled
      : DEFAULT_SETTINGS.indentedTablePreviewEnabled;

    const tableIndentWithTabEnabled = typeof loaded.tableIndentWithTabEnabled === "boolean"
      ? loaded.tableIndentWithTabEnabled
      : DEFAULT_SETTINGS.tableIndentWithTabEnabled;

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

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async setIndentedTablePreviewEnabled(enabled: boolean): Promise<void> {
    if (enabled === this.settings.indentedTablePreviewEnabled) {
      return;
    }
    this.settings.indentedTablePreviewEnabled = enabled;
    this.indentedPreviewExtensions.splice(
      0,
      this.indentedPreviewExtensions.length,
      ...(enabled ? [this.indentedPreviewExtension] : [])
    );
    this.app.workspace.updateOptions();
    await this.saveSettings();
  }

  async setTableIndentWithTabEnabled(enabled: boolean): Promise<void> {
    if (enabled === this.settings.tableIndentWithTabEnabled) {
      return;
    }
    this.settings.tableIndentWithTabEnabled = enabled;
    this.tableIndentExtensions.splice(
      0,
      this.tableIndentExtensions.length,
      ...(enabled ? [this.tableIndentExtension] : [])
    );
    this.app.workspace.updateOptions();
    await this.saveSettings();
  }

  refreshToggleRibbonButton(): void {
    const enabled = this.settings.editingAssistEnabled;
    const label = enabled
      ? "Disable auto-format and focus control while editing"
      : "Enable auto-format and focus control while editing";

    if (this.toggleRibbonEl) {
      this.toggleRibbonEl.setAttribute("aria-label", label);
      this.toggleRibbonEl.classList.toggle("is-active", enabled);
    }

    if (this.toggleStatusBarEl) {
      this.toggleStatusBarEl.setAttribute("aria-label", label);
      this.toggleStatusBarEl.setText(`Table Formatter: ${enabled ? "ON" : "OFF"}`);
    }
  }

  private async toggleEditingAssist(): Promise<void> {
    this.settings.editingAssistEnabled = !this.settings.editingAssistEnabled;
    await this.saveSettings();
    this.refreshToggleRibbonButton();
    new Notice(this.settings.editingAssistEnabled
      ? "Auto-format and focus control enabled while editing."
      : "Auto-format and focus control disabled while editing.");
  }
}

class TableFormatterSettingTab extends PluginSettingTab {
  plugin: TableFormatterPlugin;

  constructor(app: App, plugin: TableFormatterPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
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
        desc: "Choose how an empty cell is padded. Padded keeps one space on each side, giving two spaces. "
          + "Single space emits one space, which is what markdownlint's MD060 rule expects.",
        control: {
          type: "dropdown",
          key: "emptyCellFormatMode",
          defaultValue: DEFAULT_SETTINGS.emptyCellFormatMode,
          options: {
            pad: "Padded, \"|  |\"",
            single: "Single space, \"| |\""
          }
        }
      }
    ];
  }

  getControlValue(key: string): unknown {
    switch (key) {
      case "paddingSpaces":
        return this.plugin.settings.paddingSpaces === null
          ? ""
          : String(this.plugin.settings.paddingSpaces);
      case "dashCount":
        return this.plugin.settings.dashCount === null
          ? ""
          : String(this.plugin.settings.dashCount);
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
        return undefined;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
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

  display(): void {
    try {
      const { containerEl } = this;
      containerEl.empty();

      new Setting(containerEl)
        .setName("Padding spaces")
        .setDesc("Set the number of spaces around each cell. Leave blank for auto (single space).")
        .addText((text) => {
          text
            .setPlaceholder("blank or 0+")
            .setValue(this.plugin.settings.paddingSpaces === null ? "" : String(this.plugin.settings.paddingSpaces))
            .onChange(async (value) => {
              const trimmed = value.trim();
              if (trimmed === "") {
                this.plugin.settings.paddingSpaces = null;
                await this.plugin.saveSettings();
                return;
              }

              const parsed = Number(trimmed);
              if (!Number.isInteger(parsed) || parsed < 0) {
                new Notice("Padding spaces must be an integer >= 0 or blank.");
                text.setValue(this.plugin.settings.paddingSpaces === null ? "" : String(this.plugin.settings.paddingSpaces));
                return;
              }

              this.plugin.settings.paddingSpaces = parsed;
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName("Table border dash count")
        .setDesc("Number of hyphens for each delimiter cell in the table separator row. Leave blank for auto.")
        .addText((text) => {
          text
            .setPlaceholder("blank or 1+")
            .setValue(this.plugin.settings.dashCount === null ? "" : String(this.plugin.settings.dashCount))
            .onChange(async (value) => {
              const trimmed = value.trim();
              if (trimmed === "") {
                this.plugin.settings.dashCount = null;
                await this.plugin.saveSettings();
                return;
              }

              const parsed = Number(trimmed);
              if (!Number.isInteger(parsed) || parsed < 1) {
                new Notice("Dash count must be an integer >= 1 or blank.");
                text.setValue(this.plugin.settings.dashCount === null ? "" : String(this.plugin.settings.dashCount));
                return;
              }

              this.plugin.settings.dashCount = parsed;
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName("Auto-format delay")
        .setDesc("Seconds to wait after the last change before tables are auto-formatted. Longer values interfere less while typing.")
        .addText((text) => {
          text
            .setPlaceholder(String(DEFAULT_SETTINGS.modifyFormatDelaySeconds))
            .setValue(String(this.plugin.settings.modifyFormatDelaySeconds))
            .onChange(async (value) => {
              const trimmed = value.trim();
              if (trimmed === "") {
                this.plugin.settings.modifyFormatDelaySeconds = DEFAULT_SETTINGS.modifyFormatDelaySeconds;
                await this.plugin.saveSettings();
                return;
              }

              const parsed = Number(trimmed);
              if (!Number.isInteger(parsed) || parsed < 1) {
                new Notice("Auto-format delay must be an integer >= 1 or blank.");
                text.setValue(String(this.plugin.settings.modifyFormatDelaySeconds));
                return;
              }

              this.plugin.settings.modifyFormatDelaySeconds = parsed;
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName("Enable auto-format and focus control while editing")
        .setDesc("Controls modify-triggered table formatting while editing in Live Preview or Source mode.")
        .addToggle((toggle) => {
          toggle
            .setValue(this.plugin.settings.editingAssistEnabled)
            .onChange(async (value) => {
              this.plugin.settings.editingAssistEnabled = value;
              await this.plugin.saveSettings();
              this.plugin.refreshToggleRibbonButton();
            });
        });

      new Setting(containerEl)
        .setName("Render indented tables in Live Preview")
        .setDesc("Render tables nested under list items in Live Preview. This does not control automatic formatting.")
        .addToggle((toggle) => {
          toggle
            .setValue(this.plugin.settings.indentedTablePreviewEnabled)
            .onChange(async (value) => {
              await this.plugin.setIndentedTablePreviewEnabled(value);
            });
        });

      new Setting(containerEl)
        .setName("Indent selected tables with Tab")
        .setDesc("Use Tab and Shift+Tab to indent or outdent selected table lines. When disabled, Obsidian handles these keys.")
        .addToggle((toggle) => {
          toggle
            .setValue(this.plugin.settings.tableIndentWithTabEnabled)
            .onChange(async (value) => {
              await this.plugin.setTableIndentWithTabEnabled(value);
            });
        });

      new Setting(containerEl)
        .setName("Table indentation formatting")
        .setDesc("Choose whether table indentation should be preserved or removed during formatting.")
        .addDropdown((dropdown) => {
          dropdown
            .addOption("preserve", "Preserve table indentation")
            .addOption("remove", "Remove table indentation")
            .setValue(this.plugin.settings.tableIndentFormatMode)
            .onChange(async (value) => {
              this.plugin.settings.tableIndentFormatMode = value === "preserve" ? "preserve" : "remove";
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName("Empty cell formatting")
        .setDesc(
          "Choose how an empty cell is padded. Padded keeps one space on each side, giving two spaces. "
          + "Single space emits one space, which is what markdownlint's MD060 rule expects."
        )
        .addDropdown((dropdown) => {
          dropdown
            .addOption("pad", "Padded, \"|  |\"")
            .addOption("single", "Single space, \"| |\"")
            .setValue(this.plugin.settings.emptyCellFormatMode)
            .onChange(async (value) => {
              this.plugin.settings.emptyCellFormatMode = value === "single" ? "single" : "pad";
              await this.plugin.saveSettings();
            });
        });
    } catch (error) {
      console.error("Error displaying settings:", error);
    }
  }
}

class ConfirmFormatAllModal extends Modal {
  private readonly fileCount: number;
  private readonly onConfirm: () => void;

  constructor(app: App, fileCount: number, onConfirm: () => void) {
    super(app);
    this.fileCount = fileCount;
    this.onConfirm = onConfirm;
  }

  onOpen(): void {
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

  onClose(): void {
    this.contentEl.empty();
  }
}
