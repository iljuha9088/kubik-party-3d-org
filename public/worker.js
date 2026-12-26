// Фоновый поток: генерация мира, освещение и построение мешей.
'use strict';
importScripts('shared.js', 'geom.js');
const { H, B, BLOCKS, World, generateChunk, ckey } = G;
const { FACES, uvOf, quad, box, pack } = GEO;
let seed = 0, tiles = null, pos = [0, 0], view = 6, timer = false;
const world = new World(), edits = new Map();
const todo = [];                        // чанки, которые надо сгенерировать
const dirty = new Set(), meshed = new Map();
const faceTex = (b, f) => { const t = b.tex; return tiles[Array.isArray(t) ? t[f === 2 ? 0 : f === 3 ? 2 : 1] : t]; };

// ---------- свет в области 48×64×48 ----------
const R = 48, at = (x, y, z) => x + R * (z + R * y);
const data = new Uint8Array(R*R*H), sky = new Uint8Array(R*R*H), glow = new Uint8Array(R*R*H), light = new Uint8Array(R*R*H);
const queue = new Int32Array(R*R*H*4);
const falloff = BLOCKS.map(b => b.key === 'water' ? 3 : b.key === 'leaves' ? 2 : 1);
const opaque = BLOCKS.map(b => b.opaque), stops = BLOCKS.map(b => b.opaque || b.key === 'water' || b.key === 'leaves');
function flood(map, tail) {
  const STEP = [1, -1, R, -R, R*R, -R*R];
  for (let h = 0; h < tail; h++) {
    const i = queue[h], l = map[i], x = i % R, z = ((i / R) | 0) % R, y = (i / (R*R)) | 0;
    for (let d = 0; d < 6; d++) {
      if ((d === 0 && x === R-1) || (d === 1 && x === 0) || (d === 2 && z === R-1) || (d === 3 && z === 0) || (d === 4 && y === H-1) || (d === 5 && y === 0)) continue;
      const j = i + STEP[d];
      if (opaque[data[j]]) continue;
      const n = l - falloff[data[j]];
      if (n > map[j]) { map[j] = n; queue[tail++] = j; }
    }
  }
}
function relight(cx, cz) {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const src = world.chunk(cx+dx, cz+dz).data;
    for (let y = 0; y < H; y++) for (let z = 0; z < 16; z++) data.set(src.subarray(16*(z + 16*y), 16*(z + 16*y) + 16), at((dx+1)*16, y, (dz+1)*16 + z));
  }
  sky.fill(0); glow.fill(0);
  const floor = new Int8Array(R*R);
  for (let x = 0; x < R; x++) for (let z = 0; z < R; z++) {
    let y = H - 1;
    while (y >= 0 && !stops[data[at(x,y,z)]]) sky[at(x,y--,z)] = 15;
    floor[x + R*z] = y + 1;
  }
  let tail = 0;                         // в очередь идут только края освещённых столбцов
  for (let x = 0; x < R; x++) for (let z = 0; z < R; z++) {
    const low = floor[x + R*z];
    let high = low + 1;
    if (x > 0) high = Math.max(high, floor[x-1 + R*z]); if (x < R-1) high = Math.max(high, floor[x+1 + R*z]);
    if (z > 0) high = Math.max(high, floor[x + R*(z-1)]); if (z < R-1) high = Math.max(high, floor[x + R*(z+1)]);
    for (let y = low; y < Math.min(H, high); y++) queue[tail++] = at(x,y,z);
  }
  flood(sky, tail);
  tail = 0;
  for (let i = 0; i < data.length; i++) if (BLOCKS[data[i]].light) { glow[i] = BLOCKS[data[i]].light; queue[tail++] = i; }
  flood(glow, tail);
  for (let i = 0; i < light.length; i++) light[i] = sky[i] << 4 | glow[i];
}
function meshChunk(data, light, cx, cz) {
  const solid = [], water = [];
  // x, z — координаты внутри чанка; data и light охватывают 3×3 чанка
  const get = (x,y,z) => y < 0 ? B.bedrock : y >= H ? 0 : data[at(x+16,y,z+16)];
  const lightAt = (x,y,z) => y < 0 ? [0,0] : y >= H ? [1,0] : [(light[at(x+16,y,z+16)] >> 4)/15, (light[at(x+16,y,z+16)] & 15)/15];
  const white = [1,1,1];
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < H; y++) {
    const id = get(x,y,z); if (!id) continue;
    const b = BLOCKS[id];
    if (b.cross) {
      const t = faceTex(b, 0), [s, g] = lightAt(x,y,z);
      for (const [ax,az,bx,bz] of [[.15,.15,.85,.85],[.15,.85,.85,.15]]) {
        const v = [[ax,0,az,0,1],[bx,0,bz,1,1],[bx,1,bz,1,0],[ax,1,az,0,0]].map(([i,j,k,u,w]) => [x+i,y+j,z+k,...uvOf(t,u,w),s,g,1,...white]);
        quad(solid, v); quad(solid, [v[1],v[0],v[3],v[2]]);
      }
      continue;
    }
    if (b.door) {
      const t = faceTex(b, 0), l = lightAt(x,y,z);
      if (id === B.door) box(solid, x,y,z+.4, x+1,y+1,z+.6, white, t, l);
      else box(solid, x,y,z, x+.2,y+1,z+1, white, t, l);
      continue;
    }
    for (let f = 0; f < 6; f++) {
      const [n, corners, s] = FACES[f], nx = x+n[0], ny = y+n[1], nz = z+n[2], nid = get(nx,ny,nz), nb = BLOCKS[nid];
      if (nb.opaque || (nid === id && (b.liquid || b.key === 'glass'))) continue;
      const t = faceTex(b, f), [ls, lg] = b.light ? [1, 1] : lightAt(nx,ny,nz);
      const out = b.liquid ? water : solid;
      const verts = corners.map(([a,c,d,u,v]) => {
        // Единая яркость граней: без углового ambient-occlusion и чёрных пятен.
        const drop = b.liquid && c && get(x,y+1,z) !== id ? .12 : 0;
        return [x+a, y+c-drop, z+d, ...uvOf(t,u,v), ls, lg, 1, ...white];
      });
      quad(out, verts);
    }
  }
  return { solid, water };
}

// ---------- очередь работ ----------
const far = (cx, cz) => (cx - pos[0]) ** 2 + (cz - pos[1]) ** 2;
const ready = (cx, cz) => [-1,0,1].every(a => [-1,0,1].every(b => world.has(cx+a, cz+b)));
function build(cx, cz) {
  relight(cx, cz);
  const m = meshChunk(data, light, cx, cz);
  const own = new Uint8Array(16*16*H);
  for (let y = 0; y < H; y++) for (let z = 0; z < 16; z++) own.set(light.subarray(at(16,y,16+z), at(16,y,16+z) + 16), 16*(z + 16*y));
  const solid = pack(m.solid), water = pack(m.water);
  meshed.set(ckey(cx, cz), true);
  postMessage({ t:'mesh', cx, cz, solid, water, light:own }, [solid, water, own.buffer]);
}
function step() {
  timer = false;
  const start = performance.now();
  while (performance.now() - start < 12) {
    // сначала изменённые игроком чанки
    const d = dirty.values().next().value;
    if (d) { dirty.delete(d); const [cx, cz] = d.split(',').map(Number); if (world.has(cx, cz) && ready(cx, cz)) build(cx, cz); continue; }
    if (todo.length) {
      const [cx, cz] = todo.shift();
      const c = generateChunk(seed, cx, cz);
      for (const [i, v] of edits.get(ckey(cx, cz)) || []) c[i] = v;
      world.add(cx, cz, c);
      const copy = c.slice();
      postMessage({ t:'data', cx, cz, data:copy }, [copy.buffer]);
      continue;
    }
    let best = null, bd = Infinity;
    for (const c of world.chunks.values()) {
      const q = far(c.cx, c.cz);
      if (q < bd && Math.max(Math.abs(c.cx - pos[0]), Math.abs(c.cz - pos[1])) <= view && !meshed.has(ckey(c.cx, c.cz)) && ready(c.cx, c.cz)) { best = c; bd = q; }
    }
    if (!best) return;
    build(best.cx, best.cz);
  }
  wake();
}
function wake() { if (!timer) { timer = true; setTimeout(step, 0); } }
onmessage = ({ data:m }) => {
  if (m.t === 'init') { seed = m.seed; tiles = m.tiles; view = m.view; }
  if (m.t === 'pos') { pos = [m.cx, m.cz]; todo.sort((a, b) => far(...a) - far(...b)); }
  if (m.t === 'chunks') { for (const [cx, cz, list] of m.list) { edits.set(ckey(cx, cz), new Map(list)); todo.push([cx, cz]); } todo.sort((a, b) => far(...a) - far(...b)); }
  if (m.t === 'drop') for (const [cx, cz] of m.list) { world.drop(cx, cz); edits.delete(ckey(cx, cz)); meshed.delete(ckey(cx, cz)); }
  if (m.t === 'block') {
    const cx = m.x >> 4, cz = m.z >> 4, k = ckey(cx, cz);
    if (!edits.has(k)) return;
    edits.get(k).set(G.local(m.x, m.y, m.z), m.v);
    world.set(m.x, m.y, m.z, m.v);
    for (let a = (m.x - 15) >> 4; a <= (m.x + 15) >> 4; a++) for (let b = (m.z - 15) >> 4; b <= (m.z + 15) >> 4; b++)
      if (meshed.has(ckey(a, b))) dirty.add(a + ',' + b);
  }
  wake();
};
