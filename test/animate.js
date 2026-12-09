// Rewrites test.stl every 3 s for 90 s: a box whose height cycles 10 → 40 mm.
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'test.stl');

function box(w, d, h) {
  const v = [[0,0,0],[w,0,0],[w,d,0],[0,d,0],[0,0,h],[w,0,h],[w,d,h],[0,d,h]];
  const f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  let s = 'solid test\n';
  for (const [a,b,c] of f) {
    s += ' facet normal 0 0 0\n  outer loop\n';
    for (const i of [a,b,c]) s += `   vertex ${v[i].join(' ')}\n`;
    s += '  endloop\n endfacet\n';
  }
  return s + 'endsolid test\n';
}

const heights = [10, 20, 30, 40, 30, 20];
let i = 0;
const write = () => { fs.writeFileSync(out, box(30, 20, heights[i++ % heights.length])); };
write();
if (process.argv[2] !== 'once') {
  const t = setInterval(write, 3000);
  setTimeout(() => clearInterval(t), 90000);
}
