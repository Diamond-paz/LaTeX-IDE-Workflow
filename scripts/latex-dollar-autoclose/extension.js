const vscode = require('vscode');

/**
 * Complements native `["$", "$"]` autoClosingPairs in latex-language-configuration.json:
 * - Typing `$` inserts `$|$` natively.
 * - Immediately typing a second `$` at `$|$` upgrades it to `$$|$$` (cursor in the middle).
 * - Pressing Backspace at `$$|$$` cleanly deletes one symmetric pair back to `$|$`.
 * - Typing `x^2` then `$$` inside `$$x^2|$$` cleanly overtypes without adding extra `$`s.
 */
function activate(context) {
  /** @type {{ uri: string, line: number, col: number, version: number } | null} */
  let lastAutoClosedSingle = null;
  let internalEdit = false;

  const disposable = vscode.workspace.onDidChangeTextDocument(async (event) => {
    if (internalEdit) return;
    const doc = event.document;
    if (doc.languageId !== 'latex') return;
    if (event.contentChanges.length !== 1) {
      lastAutoClosedSingle = null;
      return;
    }

    const change = event.contentChanges[0];
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document !== doc) {
      lastAutoClosedSingle = null;
      return;
    }

    // 1. Detect native VS Code single `$` auto-close: inserts `$$` in one atomic edit (empty range)
    if (change.rangeLength === 0 && change.text === '$$') {
      const line = change.range.start.line;
      const col = change.range.start.character + 1; // cursor sits between `$` and `$`
      lastAutoClosedSingle = {
        uri: doc.uri.toString(),
        line,
        col,
        version: doc.version,
      };
      return;
    }

    // 2. Detect immediate 2nd `$` pressed right at `$|$`:
    //    VS Code overtypes the closing `$` (rangeLength === 1, text === '$', at exact col).
    if (
      lastAutoClosedSingle &&
      lastAutoClosedSingle.uri === doc.uri.toString() &&
      lastAutoClosedSingle.line === change.range.start.line &&
      lastAutoClosedSingle.col === change.range.start.character &&
      change.rangeLength === 1 &&
      change.text === '$'
    ) {
      const targetLine = change.range.start.line;
      const insertCol = change.range.start.character + 1; // right after `$$`
      lastAutoClosedSingle = null;

      // Double-check the line currently has `$$` immediately before insertCol
      const lineText = doc.lineAt(targetLine).text;
      if (insertCol >= 2 && lineText.slice(insertCol - 2, insertCol) === '$$') {
        internalEdit = true;
        try {
          const insertPos = new vscode.Position(targetLine, insertCol);
          await editor.edit(
            (eb) => eb.insert(insertPos, '$$'),
            { undoStopBefore: false, undoStopAfter: true }
          );
          // Place cursor cleanly between `$$` and `$$` -> `$$|$$`
          editor.selection = new vscode.Selection(insertPos, insertPos);
        } finally {
          internalEdit = false;
        }
      }
      return;
    }

    // 3. Smart Backspace at `$$|$$`: deleting the 2nd `$` also removes one closing `$` -> `$|$`
    if (change.rangeLength === 1 && change.text === '') {
      const delLine = change.range.start.line;
      const delCol = change.range.start.character;
      const lineText = doc.lineAt(delLine).text;
      // After deleting one `$` from `$$|$$`, we have `$|$$` (char before is `$`, next two are `$$`)
      if (
        delCol >= 1 &&
        lineText.charAt(delCol - 1) === '$' &&
        lineText.slice(delCol, delCol + 2) === '$$' &&
        (delCol < 2 || lineText.charAt(delCol - 2) !== '\\')
      ) {
        lastAutoClosedSingle = {
          uri: doc.uri.toString(),
          line: delLine,
          col: delCol,
          version: doc.version + 1,
        };
        internalEdit = true;
        try {
          await editor.edit(
            (eb) => eb.delete(new vscode.Range(delLine, delCol, delLine, delCol + 1)),
            { undoStopBefore: false, undoStopAfter: true }
          );
          const pos = new vscode.Position(delLine, delCol);
          editor.selection = new vscode.Selection(pos, pos);
        } finally {
          internalEdit = false;
        }
        return;
      }
    }

    lastAutoClosedSingle = null;
  });

  // Also clear state if cursor moves away manually
  const selDisposable = vscode.window.onDidChangeTextEditorSelection((e) => {
    if (!lastAutoClosedSingle || internalEdit) return;
    const sel = e.selections[0];
    if (
      !sel ||
      !sel.isEmpty ||
      e.textEditor.document.uri.toString() !== lastAutoClosedSingle.uri ||
      sel.active.line !== lastAutoClosedSingle.line ||
      sel.active.character !== lastAutoClosedSingle.col
    ) {
      lastAutoClosedSingle = null;
    }
  });

  context.subscriptions.push(disposable, selDisposable);
}

function deactivate() {}

module.exports = { activate, deactivate };
