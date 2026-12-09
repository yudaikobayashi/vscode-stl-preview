const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

// Loaded fresh each time a viewer tab opens, so edits here apply without reloading the window.
function resolve(context, document, panel) {
  const file = document.uri.fsPath;
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  panel.webview.options = { enableScripts: true, localResourceRoots: [media] };
  const js = vscode.Uri.joinPath(media, 'webview.js');
  const script = panel.webview.asWebviewUri(js) + '?v=' + fs.statSync(js.fsPath).mtimeMs;
  const csp = panel.webview.cspSource;
  panel.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${csp}; style-src 'unsafe-inline';">
<style>html,body{margin:0;height:100%;overflow:hidden;background:#f3f3f3;font:12px system-ui,sans-serif;color:#333}
canvas{display:block}
#bar{position:absolute;top:8px;left:8px;display:flex;gap:6px;align-items:center}
#bar button{font:inherit;padding:3px 10px;border:1px solid #bbb;background:#fff;border-radius:3px;cursor:pointer}
#bar button.on{background:#dde8f5;border-color:#7a9cc6}
#info{position:absolute;bottom:8px;left:8px;color:#666}
#flash{position:absolute;top:8px;right:8px;color:#666;padding:2px 6px;border-radius:3px;transition:background-color 1.2s}
#flash.hit{background:#c8ecc8;transition:none}</style>
</head><body>
<div id="bar"><button id="fit">Fit</button><button id="edges">Edges</button><button id="wire">Wireframe</button><button id="persp">Ortho</button></div>
<div id="info"></div><div id="flash"></div>
<script src="${script}"></script></body></html>`;

  let timer = null;
  let lastSig = '';
  const send = (reload) => {
    let buf, st;
    try { st = fs.statSync(file); buf = fs.readFileSync(file); } catch { return; }
    const sig = st.size + ':' + st.mtimeMs;
    if (reload && sig === lastSig) return;
    lastSig = sig;
    panel.webview.postMessage({ type: 'load', reload, data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), mtime: st.mtimeMs, name: path.basename(file) });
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
    if (m.type === 'parseError') { lastSig = ''; schedule(); } // half-written file: retry
  });
  panel.onDidDispose(() => { clearTimeout(timer); clearInterval(poll); if (watcher) watcher.close(); });
}

module.exports = { resolve };
