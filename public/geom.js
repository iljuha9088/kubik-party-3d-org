// Геометрия кубов и упаковка вершин: общая для основного и фонового потока.
(function (root) {
'use strict';
const TILE = 16, ATLAS = 256;
// Грани куба: нормаль и 4 угла (u,v).  Порядок: +x -x +y -y +z -z
const FACES = [
  [[1,0,0], [[1,0,1,0,1],[1,0,0,1,1],[1,1,0,1,0],[1,1,1,0,0]], 1],
  [[-1,0,0],[[0,0,0,0,1],[0,0,1,1,1],[0,1,1,1,0],[0,1,0,0,0]], 1],
  [[0,1,0], [[0,1,1,0,1],[1,1,1,1,1],[1,1,0,1,0],[0,1,0,0,0]], 1],
  [[0,-1,0],[[0,0,0,0,1],[1,0,0,1,1],[1,0,1,1,0],[0,0,1,0,0]], .5],
  [[0,0,1], [[0,0,1,0,1],[1,0,1,1,1],[1,1,1,1,0],[0,1,1,0,0]], 1],
  [[0,0,-1],[[1,0,0,0,1],[0,0,0,1,1],[0,1,0,1,0],[1,1,0,0,0]], .82],
];
const uvOf = (t, u, v) => [(t % 16 * TILE + .02 + u * 15.96) / ATLAS, (Math.floor(t / 16) * TILE + .02 + v * 15.96) / ATLAS];
function quad(out, verts) { for (const i of [0,1,2,0,2,3]) out.push(...verts[i]); }
// Произвольный параллелепипед с плоским цветом или текстурой
function box(out, x0,y0,z0, x1,y1,z1, color, t = 0, light = [1,0]) {
  FACES.forEach(([, c, s], f) => {
    const tl = Array.isArray(t) ? t[f] : t;
    quad(out, c.map(([a,b,d,u,v]) => [a?x1:x0, b?y1:y0, d?z1:z0, ...uvOf(tl,u,v), light[0], light[1], s, ...color]));
  });
}

// 11 чисел на вершину -> 20 байт (было 44)
function pack(a) {
  const n = a.length / 11, buf = new ArrayBuffer(n * 20), s = new Int16Array(buf), u = new Uint16Array(buf), b = new Uint8Array(buf);
  for (let v = 0; v < n; v++) {
    const i = v * 11, w = v * 10, o = v * 20;
    s[w] = Math.round(a[i]*32); s[w+1] = Math.round(a[i+1]*32); s[w+2] = Math.round(a[i+2]*32);
    u[w+4] = Math.round(a[i+3]*65535); u[w+5] = Math.round(a[i+4]*65535);
    for (let k = 0; k < 3; k++) { b[o+12+k] = Math.round(a[i+5+k]*255); b[o+16+k] = Math.round(a[i+8+k]*255); }
  }
  return buf;
}
root.GEO = { FACES, uvOf, quad, box, pack };
})(typeof self !== 'undefined' ? self : this);
