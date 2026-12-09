const vscode = require('vscode');

function activate(context) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider('stlLive.viewer', new Provider(context), {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: true,
    })
  );

  // Some openers (e.g. chat links) force the text editor. Swap those tabs for the viewer.
  const isStlText = (tab) => tab.input instanceof vscode.TabInputText && /\.stl$/i.test(tab.input.uri.fsPath);
  const swap = async (tab) => {
    const uri = tab.input.uri;
    const viewColumn = tab.group.viewColumn;
    await vscode.commands.executeCommand('vscode.openWith', uri, 'stlLive.viewer', { viewColumn, preview: false });
    try { await vscode.window.tabGroups.close(tab); } catch {}
  };
  context.subscriptions.push(
    vscode.window.tabGroups.onDidChangeTabs((e) => {
      for (const tab of [...e.opened, ...e.changed]) if (isStlText(tab)) swap(tab);
    })
  );
  for (const g of vscode.window.tabGroups.all) for (const tab of g.tabs) if (isStlText(tab)) swap(tab);
}

class Provider {
  constructor(context) { this.context = context; }

  openCustomDocument(uri) { return { uri, dispose() {} }; }

  resolveCustomEditor(document, panel) {
    const mod = require.resolve('./provider');
    delete require.cache[mod];
    require(mod).resolve(this.context, document, panel);
  }
}

module.exports = { activate, deactivate() {} };
