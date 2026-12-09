import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

const vscode = acquireVsCodeApi();

// ---------- Settings ----------
const DEFAULTS = { theme: 'follow', color: '#4a90d9', mode: 'shaded', ortho: false };
let settings = { ...DEFAULTS, ...(vscode.getState()?.settings || {}) };
function save() {
  vscode.setState({ settings });
  vscode.postMessage({ type: 'saveSettings', settings });
}
const COLORS = ['#4a90d9', '#9aa0a6', '#e8833a', '#4caf50', '#d64545', '#f2f2f2'];

// ---------- UI (built here; drop whatever the host page brought) ----------
document.querySelectorAll('style').forEach((s) => s.remove());
for (const id of ['bar', 'info', 'flash']) document.getElementById(id)?.remove();
const style = document.createElement('style');
style.textContent = `
body{--bg:var(--vscode-editor-background);--fg:var(--vscode-foreground);--muted:var(--vscode-descriptionForeground);
  --panel:var(--vscode-editorWidget-background);--border:var(--vscode-widget-border,rgba(128,128,128,.4));
  --hover:rgba(128,128,128,.18);--on:rgba(128,128,128,.32);--shadow:rgba(0,0,0,.25)}
body.t-light{--bg:#f3f3f3;--fg:#333;--muted:#777;--panel:#fff;--border:#cfcfcf;--hover:rgba(0,0,0,.06);--on:rgba(0,0,0,.13);--shadow:rgba(0,0,0,.12)}
body.t-dark{--bg:#1e1e1e;--fg:#d4d4d4;--muted:#999;--panel:#2b2b2b;--border:#4a4a4a;--hover:rgba(255,255,255,.08);--on:rgba(255,255,255,.18);--shadow:rgba(0,0,0,.5)}
html,body{margin:0;height:100%;overflow:hidden;background:var(--bg);
  font:12px var(--vscode-font-family,system-ui),sans-serif;color:var(--fg)}
canvas{display:block}
#bar{position:absolute;top:8px;left:8px;display:flex;gap:6px}
.group{display:flex;gap:1px;padding:2px;background:var(--panel);border:1px solid var(--border);border-radius:4px;
  box-shadow:0 1px 3px var(--shadow)}
button{font:inherit;color:var(--fg);background:none;border:0;border-radius:3px;padding:4px 10px;cursor:pointer}
button:hover,button.open{background:var(--hover)}
button.on{background:var(--on)}
#cubeWrap{position:absolute;top:6px;right:6px;width:100px;height:100px}
#cube{cursor:pointer}
#gear{font-size:17px;line-height:1;padding:2px 8px}
#home{position:absolute;top:0;left:-4px;padding:2px 5px;font-size:13px;line-height:1}
.menu{position:absolute;min-width:150px;padding:4px;background:var(--panel);border:1px solid var(--border);
  border-radius:4px;box-shadow:0 2px 8px var(--shadow);display:none;z-index:10}
.menu.show{display:block}
.menu>button{display:flex;width:100%;text-align:left;padding:4px 8px}
.menu>button::before{content:'';width:16px;flex:none}
.menu>button.on{background:none}
.menu>button.on::before{content:'✓'}
.menu>button:hover{background:var(--hover)}
.menu hr{border:0;border-top:1px solid var(--border);margin:4px 0}
.menu .label{padding:2px 8px;color:var(--muted);font-size:11px}
.swatches{display:flex;gap:6px;padding:4px 8px 4px 24px;align-items:center}
.sw{width:16px;height:16px;padding:0;border-radius:3px;border:1px solid var(--border)}
.sw:hover{filter:brightness(1.1)}
.sw.on{outline:2px solid var(--vscode-focusBorder,#007fd4);outline-offset:1px}
.swatches input{width:22px;height:20px;padding:0;border:0;background:none;cursor:pointer}
#info{position:absolute;bottom:6px;left:10px;color:var(--muted);font-size:11px;white-space:pre;pointer-events:none}
#spinner{position:absolute;left:50%;top:50%;width:28px;height:28px;margin:-14px;border-radius:50%;
  border:3px solid var(--border);border-top-color:var(--fg);animation:spin .8s linear infinite;display:none}
#spinner.show{display:block}
@keyframes spin{to{transform:rotate(360deg)}}`;
document.head.append(style);

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const bar = el('div', { id: 'bar' });
const info = el('div', { id: 'info' });
const spinner = el('div', { id: 'spinner' });
document.body.append(bar, info, spinner);

let openMenu = null;
function closeMenu() { if (openMenu) { openMenu.menu.classList.remove('show'); openMenu.btn.classList.remove('open'); openMenu = null; } }
document.addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.menu.contains(e.target) && e.target !== openMenu.btn) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

function menuButton(btn, build) {
  const menu = el('div', { className: 'menu' });
  document.body.append(menu);
  btn.onclick = () => {
    const was = openMenu?.menu === menu;
    closeMenu();
    if (was) return;
    menu.replaceChildren();
    build(menu);
    const r = btn.getBoundingClientRect();
    menu.style.left = r.left + 'px';
    menu.style.top = r.bottom + 4 + 'px';
    menu.classList.add('show');
    btn.classList.add('open');
    openMenu = { btn, menu };
  };
  return btn;
}
const item = (menu, label, on, fn) => {
  const b = el('button', { textContent: label, className: on ? 'on' : '' });
  b.onclick = () => { closeMenu(); fn(); };
  menu.append(b);
};

// ---------- Scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.6);
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
scene.add(hemi, sun);

const persp = new THREE.PerspectiveCamera(40, 1, 0.1, 1e6);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
let camera = persp;
for (const c of [persp, ortho]) c.up.set(0, 0, 1); // Z up, like slicers
persp.position.set(100, -150, 100);

let controls = makeControls();
function makeControls(target) {
  const c = new OrbitControls(camera, renderer.domElement);
  c.enableDamping = false;
  c.screenSpacePanning = true;
  if (target) c.target.copy(target);
  c.addEventListener('change', render);
  return c;
}

const material = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
const edgeMat = new THREE.LineBasicMaterial();
let mesh = null, edges = null, grid = null, box = null, size = 1;

// ---------- View cube ----------
const cubeWrap = el('div', { id: 'cubeWrap' });
const cubeRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
cubeRenderer.setPixelRatio(window.devicePixelRatio);
cubeRenderer.setSize(100, 100);
cubeRenderer.domElement.id = 'cube';
const homeBtn = el('button', { id: 'home', textContent: '⌂', title: 'Home view' });
cubeWrap.append(cubeRenderer.domElement, homeBtn);
document.body.append(cubeWrap);

const cubeScene = new THREE.Scene();
const cubeCam = new THREE.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 10);
const cubeGroup = new THREE.Group();
cubeGroup.rotation.x = Math.PI / 2; // internal Y-up box → world Z-up, so labels stand upright
cubeScene.add(cubeGroup);
// BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z (internal) = Right, Left, Top, Bottom, Front, Back (world)
const FACE_LABELS = ['RIGHT', 'LEFT', 'TOP', 'BOTTOM', 'FRONT', 'BACK'];
const cubeMats = FACE_LABELS.map(() => new THREE.MeshBasicMaterial());
const cubeMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cubeMats);
const cubeEdges = new THREE.LineSegments(new THREE.EdgesGeometry(cubeMesh.geometry), new THREE.LineBasicMaterial());
const hover = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0x2f7fd4 }));
hover.visible = false;
cubeGroup.add(cubeMesh, cubeEdges);
cubeScene.add(hover);

function paintCube() {
  const face = dark ? '#3a3a3a' : '#f7f7f7', text = dark ? '#d8d8d8' : '#555', line = dark ? 0x777777 : 0x999999;
  FACE_LABELS.forEach((label, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = face; g.fillRect(0, 0, 128, 128);
    g.fillStyle = text; g.font = '600 22px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, 64, 66);
    cubeMats[i].map?.dispose();
    cubeMats[i].map = new THREE.CanvasTexture(c);
    cubeMats[i].map.colorSpace = THREE.SRGBColorSpace;
    cubeMats[i].needsUpdate = true;
  });
  cubeEdges.material.color.set(line);
}

function renderCube() {
  const dir = camera.position.clone().sub(controls.target).normalize();
  cubeCam.position.copy(dir).multiplyScalar(3);
  cubeCam.quaternion.copy(camera.quaternion);
  cubeRenderer.render(cubeScene, cubeCam);
}

// Direction picked on the cube: faces, edges and corners (26 directions).
const ray = new THREE.Raycaster();
function cubePick(e) {
  const r = cubeRenderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cubeCam);
  const hit = ray.intersectObject(cubeMesh)[0];
  if (!hit) return null;
  const p = hit.point;
  const snap = (v) => (Math.abs(v) > 0.3 ? Math.sign(v) : 0);
  return new THREE.Vector3(snap(p.x), snap(p.y), snap(p.z));
}
cubeRenderer.domElement.addEventListener('pointermove', (e) => {
  const d = cubePick(e);
  hover.visible = !!d;
  if (d) hover.position.copy(d).multiplyScalar(0.5);
  renderCube();
});
cubeRenderer.domElement.addEventListener('pointerleave', () => { hover.visible = false; renderCube(); });
cubeRenderer.domElement.addEventListener('click', (e) => {
  const d = cubePick(e);
  if (!d) return;
  if (d.x === 0 && d.y === 0) d.y = -1e-4; // straight up/down: keep a heading so "front" stays at the bottom
  moveCamera(d);
});

// ---------- Theme ----------
let dark = false;
function applyTheme() {
  const cls = document.body.classList;
  cls.toggle('t-light', settings.theme === 'light');
  cls.toggle('t-dark', settings.theme === 'dark');
  dark = settings.theme === 'dark' || (settings.theme === 'follow' && (cls.contains('vscode-dark') || cls.contains('vscode-high-contrast')));
  const bg = getComputedStyle(document.body).backgroundColor;
  renderer.setClearColor(new THREE.Color(bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : dark ? '#1e1e1e' : '#f3f3f3'));
  material.color.set(settings.color);
  edgeMat.color.set(dark ? 0x101010 : 0x1a1a1a);
  hemi.groundColor.set(dark ? 0x444444 : 0x888888);
  paintCube();
  if (box) buildGrid();
  render();
}
new MutationObserver(applyTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// ---------- Rendering ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  const half = ortho.top || 100;
  ortho.left = -half * w / h; ortho.right = half * w / h; ortho.updateProjectionMatrix();
  render();
}
window.addEventListener('resize', resize);

function render() {
  sun.position.copy(camera.position).add(new THREE.Vector3(size, -size, size * 2));
  renderer.render(scene, camera);
  renderCube();
}

function buildEdges() {
  if (edges) { scene.remove(edges); edges.geometry.dispose(); edges = null; }
  if (settings.mode === 'edges' && mesh) { edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), edgeMat); scene.add(edges); }
}

function buildGrid() {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  const s = Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
  const step = Math.pow(10, Math.round(Math.log10(Math.max(s, 1) / 10))); // about 10 cells across
  const n = Math.ceil((s * 1.5) / step) + 2;
  grid = dark ? new THREE.GridHelper(n * step, n, 0x555555, 0x3a3a3a) : new THREE.GridHelper(n * step, n, 0xbbbbbb, 0xdddddd);
  grid.rotation.x = Math.PI / 2;
  const c = box.getCenter(new THREE.Vector3());
  grid.position.set(Math.round(c.x / step) * step, Math.round(c.y / step) * step, box.min.z);
  scene.add(grid);
}

// ---------- Camera moves ----------
const HOME = new THREE.Vector3(1, -1.4, 0.9);
let anim = 0;
function moveCamera(dir, center, dist) {
  const from = camera.position.clone().sub(controls.target);
  const to = dir.clone().normalize().multiplyScalar(dist ?? from.length());
  const t0 = controls.target.clone(), t1 = center ?? t0;
  const start = performance.now(), id = ++anim;
  const Z = new THREE.Vector3(0, 0, 1);
  const qFrom = new THREE.Quaternion().setFromUnitVectors(Z, from.clone().normalize());
  const qTo = new THREE.Quaternion().setFromUnitVectors(Z, to.clone().normalize());
  const l0 = from.length(), l1 = to.length();
  const step = (now) => {
    if (id !== anim) return;
    const k = Math.min(1, (now - start) / 250), e = 1 - Math.pow(1 - k, 3);
    const off = Z.clone().applyQuaternion(qFrom.clone().slerp(qTo, e)).multiplyScalar(l0 + (l1 - l0) * e);
    controls.target.lerpVectors(t0, t1, e);
    camera.position.copy(controls.target).add(off);
    controls.update();
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
homeBtn.onclick = () => moveCamera(HOME);

function fit(animate = true) {
  if (!box) return;
  const center = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length() / 2 || 1;
  const dist = r / Math.sin(THREE.MathUtils.degToRad(persp.fov / 2));
  const h = r * 1.1, a = window.innerWidth / window.innerHeight;
  Object.assign(ortho, { top: h, bottom: -h, left: -h * a, right: h * a, zoom: 1 });
  ortho.updateProjectionMatrix();
  if (animate) return moveCamera(camera.position.clone().sub(controls.target), center, dist);
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(HOME.clone().normalize(), dist);
  controls.update();
  render();
}

function setOrtho(on) {
  if ((camera === ortho) === on) return;
  const target = controls.target.clone();
  const from = camera, to = on ? ortho : persp;
  to.position.copy(from.position);
  if (on) {
    const h = from.position.distanceTo(target) * Math.tan(THREE.MathUtils.degToRad(persp.fov / 2)), a = window.innerWidth / window.innerHeight;
    Object.assign(ortho, { top: h, bottom: -h, left: -h * a, right: h * a, zoom: 1 });
    ortho.updateProjectionMatrix();
  } else {
    const dist = (ortho.top / ortho.zoom) / Math.tan(THREE.MathUtils.degToRad(persp.fov / 2));
    persp.position.copy(target).addScaledVector(from.position.clone().sub(target).normalize(), dist);
  }
  controls.dispose();
  camera = to;
  controls = makeControls(target);
  controls.update();
  render();
}

// ---------- Toolbar ----------
function segmented(options, key) {
  const g = el('div', { className: 'group' });
  const btns = options.map(([value, label, title]) => {
    const b = el('button', { textContent: label, title });
    b.onclick = () => set(key, value);
    g.append(b);
    return [value, b];
  });
  bar.append(g);
  return () => btns.forEach(([v, b]) => b.classList.toggle('on', settings[key] === v));
}

bar.append(el('div', { className: 'group' }, el('button', { textContent: 'Fit', title: 'Fit model to view', onclick: () => fit() })));
const syncMode = segmented([['shaded', 'Shaded'], ['edges', 'Edges', 'Shaded with edges'], ['wire', 'Wireframe']], 'mode');
bar.append(el('div', { className: 'group' }, menuButton(el('button', { id: 'gear', textContent: '\u2699\uFE0E', title: 'Settings' }), (m) => {
  m.append(el('div', { className: 'label', textContent: 'Theme' }));
  for (const [k, label] of [['follow', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]) item(m, label, settings.theme === k, () => set('theme', k));
  m.append(el('hr'), el('div', { className: 'label', textContent: 'Projection' }));
  item(m, 'Perspective', !settings.ortho, () => set('ortho', false));
  item(m, 'Orthographic', settings.ortho, () => set('ortho', true));
  m.append(el('hr'), el('div', { className: 'label', textContent: 'Color' }));
  const row = el('div', { className: 'swatches' });
  for (const c of COLORS) {
    const s = el('button', { className: 'sw' + (settings.color === c ? ' on' : ''), title: c });
    s.style.background = c;
    s.onclick = () => { set('color', c); row.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === s)); };
    row.append(s);
  }
  const custom = el('input', { type: 'color', value: settings.color, title: 'Custom' });
  custom.oninput = () => { settings.color = custom.value; material.color.set(custom.value); render(); row.querySelectorAll('.sw').forEach((x) => x.classList.remove('on')); };
  custom.onchange = () => set('color', custom.value);
  row.append(custom);
  m.append(row);
})));

function applySettings() {
  material.wireframe = settings.mode === 'wire';
  buildEdges();
  setOrtho(settings.ortho);
  syncMode();
  applyTheme();
}
function set(k, v) { settings[k] = v; save(); applySettings(); }

// ---------- Loading ----------
function stamp(ms) {
  const t = new Date(ms), p = (n) => String(n).padStart(2, '0');
  const time = `${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`;
  return t.toDateString() === new Date().toDateString() ? time : `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${time}`;
}

let loadSeq = 0;
async function load(m) {
  const id = ++loadSeq;
  const { reload, name, mtime } = m;
  if (!reload) info.textContent = `Loading ${name}…`;
  clearTimeout(firstSpin);
  const spinTimer = setTimeout(() => spinner.classList.add('show'), 1000);
  const done = () => { clearTimeout(spinTimer); if (id === loadSeq) spinner.classList.remove('show'); };
  let geom;
  try {
    let buf;
    if (m.url) {
      const res = await fetch(m.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buf = await res.arrayBuffer();
    } else { // older host sends the bytes
      const b = typeof m.data === 'string' ? Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0)) : m.data;
      buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    }
    if (id !== loadSeq) return done();
    // Parsing blocks the page, so a timer can't fire during it: show the spinner up front for big files.
    if (buf.byteLength > 10e6) spinner.classList.add('show');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    geom = new STLLoader().parse(buf);
    if (!geom.attributes.position || geom.attributes.position.count === 0) throw new Error('No triangles');
  } catch (err) {
    done();
    info.textContent = `${name}    Could not load: ${err?.message || err}`;
    vscode.postMessage({ type: 'parseError' });
    return;
  }
  done();
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  box = geom.boundingBox;
  size = box.getSize(new THREE.Vector3()).length() || 1;

  if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
  mesh = new THREE.Mesh(geom, material);
  scene.add(mesh);
  buildEdges();
  buildGrid();

  const d = box.getSize(new THREE.Vector3());
  const tris = (geom.attributes.position.count / 3).toLocaleString();
  info.textContent = `${name}    ${d.x.toFixed(2)} × ${d.y.toFixed(2)} × ${d.z.toFixed(2)} mm    ${tris} tris    Modified ${stamp(mtime || Date.now())}`;

  vscode.postMessage({ type: 'loaded' });
  if (reload) render();
  else {
    setOrtho(false);
    fit(false);
    setOrtho(settings.ortho);
  }
}

window.addEventListener('message', (e) => {
  const m = e.data;
  if (m.type === 'settings') { settings = { ...DEFAULTS, ...m.settings }; vscode.setState({ settings }); applySettings(); }
  if (m.type === 'load') load(m);
});

// The host may take a while to read a big file before anything arrives.
const firstSpin = setTimeout(() => spinner.classList.add('show'), 1000);
resize();
applySettings();
vscode.postMessage({ type: 'ready' });
