const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

function resolve(context, document, panel) {
  const file = document.uri.fsPath;
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const dir = vscode.Uri.file(path.dirname(file));
  panel.webview.options = { enableScripts: true, localResourceRoots: [media, dir] };
  const js = vscode.Uri.joinPath(media, 'webview.js');
  const script = panel.webview.asWebviewUri(js) + '?v=' + fs.statSync(js.fsPath).mtimeMs;
  const csp = panel.webview.cspSource;
  panel.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${csp}; connect-src ${csp}; style-src 'unsafe-inline';">
</head><body><script src="${script}"></script></body></html>`;

  // The webview fetches the file itself (fast for large files); we only tell it when to.
  let timer = null;
  let lastSig = '';
  let retries = 0;
  const send = (reload) => {
    let st;
    try { st = fs.statSync(file); } catch { return; }
    const sig = st.size + ':' + st.mtimeMs;
    if (reload && sig === lastSig) return;
    lastSig = sig;
    const url = panel.webview.asWebviewUri(document.uri).toString() + '?v=' + st.mtimeMs;
    panel.webview.postMessage({ type: 'load', reload, url, mtime: st.mtimeMs, name: path.basename(file) });
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => send(true), 250); };

  // Watch the directory (not the file) so atomic replace / rename-over still triggers.
  let watcher = null;
  try {
    watcher = fs.watch(path.dirname(file), (ev, name) => {
      if (!name || name.toLowerCase() === path.basename(file).toLowerCase()) schedule();
    });
  } catch {}
  // Fallback poll in case the OS watcher misses something.
  const poll = setInterval(() => {
    try { const st = fs.statSync(file); if (st.size + ':' + st.mtimeMs !== lastSig) schedule(); } catch {}
  }, 1000);

  panel.webview.onDidReceiveMessage((m) => {
    if (m.type === 'ready') {
      panel.webview.postMessage({ type: 'settings', settings: context.globalState.get('settings') || {} });
      send(false);
    }
    if (m.type === 'saveSettings') context.globalState.update('settings', m.settings);
    // Half-written file: retry a few times, then wait for the next change.
    if (m.type === 'parseError' && retries++ < 5) { lastSig = ''; schedule(); }
    if (m.type === 'loaded') retries = 0;
  });
  panel.onDidDispose(() => { clearTimeout(timer); clearInterval(poll); if (watcher) watcher.close(); });
}

module.exports = { resolve };
