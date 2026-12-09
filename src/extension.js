const vscode = require('vscode');

function activate(context) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider('stlPreview.viewer', new Provider(context), {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: true,
    })
  );

  // Some openers (e.g. chat links) force the text editor. Swap those tabs for the viewer,
  // unless the user chose the text editor themselves (Reopen Editor With...).
  const enabled = () => vscode.workspace.getConfiguration('stlPreview').get('replaceTextEditor', true);
  const keepText = new Set(); // uris the user deliberately reopened as text
  const isStlText = (tab) => tab.input instanceof vscode.TabInputText && /\.stl$/i.test(tab.input.uri.fsPath);
  const swap = async (tab) => {
    const uri = tab.input.uri;
    await vscode.commands.executeCommand('vscode.openWith', uri, 'stlPreview.viewer', { viewColumn: tab.group.viewColumn, preview: false });
    try { await vscode.window.tabGroups.close(tab); } catch {}
  };
  context.subscriptions.push(
    vscode.window.tabGroups.onDidChangeTabs((e) => {
      const fromViewer = new Set(e.closed
        .filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === 'stlPreview.viewer')
        .map((t) => t.input.uri.toString()));
      for (const t of e.closed) if (isStlText(t)) keepText.delete(t.input.uri.toString());
      for (const tab of e.opened) {
        if (!isStlText(tab)) continue;
        const key = tab.input.uri.toString();
        if (fromViewer.has(key)) keepText.add(key);
      }
      if (!enabled()) return;
      for (const tab of [...e.opened, ...e.changed]) {
        if (isStlText(tab) && !keepText.has(tab.input.uri.toString())) swap(tab);
      }
    })
  );
  if (enabled()) for (const g of vscode.window.tabGroups.all) for (const tab of g.tabs) if (isStlText(tab)) swap(tab);
}

class Provider {
  constructor(context) { this.context = context; }

  openCustomDocument(uri) { return { uri, dispose() {} }; }

  resolveCustomEditor(document, panel) {
    require('./provider').resolve(this.context, document, panel);
  }
}

module.exports = { activate, deactivate() {} };
