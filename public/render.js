// Небольшой воксельный рендер на WebGL: свои пиксельные текстуры, чанки, свет и модели.
(function () {
'use strict';
const { H, BLOCKS, ITEMS } = G;
const { uvOf, box, pack } = GEO;

// ---------- текстуры (рисуются кодом) ----------
const TILE = 16, ATLAS = 256;
const atlas = document.createElement('canvas'); atlas.width = atlas.height = ATLAS;
const ac = atlas.getContext('2d');
const tiles = {};
let tileN = 0, seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function tile(name, fn) {
  const x = tileN % 16 * TILE, y = Math.floor(tileN / 16) * TILE;
  tiles[name] = tileN++;
  const px = (i, j, c, w = 1, h = 1) => { ac.fillStyle = c; ac.fillRect(x + i, y + j, w, h); };
  fn(px);
}
const shade = (hex, d) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[16, 8, 0].map(s => Math.max(0, Math.min(255, ((n >> s) & 255) + d))).join()})`; };
const grain = (px, base, amp) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) px(i, j, shade(base, Math.floor((rnd() - .5) * amp))); };
const flat = (name, base, amp = 26) => tile(name, px => grain(px, base, amp));
tile('white', px => px(0, 0, '#fff', 16, 16));
flat('grassTop', '#63a944', 36); flat('dirt', '#85603f', 34);
tile('grassSide', px => { grain(px, '#85603f', 34); for (let i = 0; i < 16; i++) { const h = 3 + Math.floor(rnd() * 3); for (let j = 0; j < h; j++) px(i, j, shade('#63a944', Math.floor(rnd()*30) - 15)); } });
flat('stone', '#8a8d8f', 20);
tile('cobble', px => { grain(px, '#5f6263', 12); for (const [a,b,w,h] of [[1,1,6,4],[8,0,7,5],[0,6,4,5],[5,6,7,4],[13,6,3,5],[2,12,6,4],[9,11,6,4]]) { px(a,b,'#94989a',w,h); px(a,b,'#abafb0',w-1,1); } });
flat('sand', '#dccb8c', 20); flat('snow', '#eef5f8', 12);
tile('snowSide', px => { grain(px, '#85603f', 34); for (let i = 0; i < 16; i++) px(i, 0, '#eef5f8', 1, 3 + Math.floor(rnd() * 3)); });
tile('log', px => { for (let i = 0; i < 16; i++) { const c = shade('#6e5030', Math.floor(rnd()*44) - 22); px(i, 0, c, 1, 16); } });
tile('logTop', px => { grain(px, '#6e5030', 16); px(2,2,'#b8935a',12,12); px(4,4,'#94713f',8,8); px(6,6,'#b8935a',4,4); });
tile('leaves', px => { for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if (rnd() > .18) px(i, j, shade('#3d8a35', Math.floor(rnd()*60) - 30)); });
tile('planks', px => { grain(px, '#b48a52', 16); for (let j = 3; j < 16; j += 4) px(0, j, '#76572f', 16, 1); for (const [i,j] of [[5,0],[12,4],[3,8],[10,12]]) px(i, j, '#76572f', 1, 3); });
tile('glass', px => { px(0,0,'#cfeaf2',16,1); px(0,15,'#cfeaf2',16,1); px(0,0,'#cfeaf2',1,16); px(15,0,'#cfeaf2',1,16); for (let i = 3; i < 8; i++) px(i, 10 - i, '#fff'); });
tile('brick', px => { px(0,0,'#c9b9a6',16,16); for (let r = 0; r < 4; r++) for (let c = -1; c < 2; c++) { const i = c * 8 + (r % 2) * 4 + 4; const a = Math.max(0, i), b = Math.min(16, i + 7); if (b > a) px(a, r*4, shade('#a8503c', Math.floor(rnd()*24) - 12), b - a, 3); } });
const ore = (name, col) => tile(name, px => { grain(px, '#8a8d8f', 20); for (const [a,b] of [[2,3],[9,2],[5,8],[12,9],[3,12],[10,13]]) { px(a,b,col,3,2); px(a+1,b-1,shade(col,45)); } });
ore('coalOre', '#2a2a2c'); ore('ironOre', '#d5a98a'); ore('goldOre', '#f0c838'); ore('crystalOre', '#46d8e0');
flat('prismarine','#4b9b91',24); flat('seaLantern','#d8f6df',12);
tile('coral', px => { grain(px,'#e28b83',22); for(let i=2;i<15;i+=5) px(i,2,'#f5c2a8',2,12); });
tile('coralPlant', px => { px(7,8,'#e65c9a',3,8); px(4,4,'#f18ab6',8,5); px(3,5,'#f18ab6',10,3); });
tile('kelp', px => { for(let i=5;i<12;i+=3) px(i,1,'#347b43',2,15); px(4,5,'#5ca65b',8,2); });
flat('bedrock', '#414143', 80);
tile('water', px => { for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) px(i, j, `rgba(50,110,${200 + Math.floor(rnd()*35)},.68)`); });
tile('torch', px => { px(7,7,'#7a5530',2,9); px(7,5,'#ffb52e',2,2); px(7,4,'#fff1a0',2,1); });
tile('tableTop', px => { grain(px, '#b48a52', 14); px(0,0,'#5d4022',16,2); px(0,14,'#5d4022',16,2); px(0,0,'#5d4022',2,16); px(14,0,'#5d4022',2,16); px(7,2,'#76572f',2,12); px(2,7,'#76572f',12,2); });
tile('tableSide', px => { grain(px, '#8f6b3c', 14); px(0,0,'#b48a52',16,3); px(3,5,'#555',5,2); px(5,7,'#6b4a26',1,6); px(10,5,'#ccc',3,5); px(11,10,'#6b4a26',1,4); });
tile('furnace', px => { grain(px, '#77797b', 16); px(3,3,'#333',10,3); px(3,8,'#222',10,6); px(5,11,'#f08a24',6,3); px(6,10,'#ffd04a',3,2); });
tile('door', px => { grain(px, '#a57a45', 14); px(0,0,'#6b4a26',16,1); px(0,0,'#6b4a26',1,16); px(15,0,'#6b4a26',1,16); px(3,3,'#6b4a26',4,4); px(9,3,'#6b4a26',4,4); px(3,10,'#6b4a26',10,1); px(12,8,'#e3c75a',2,2); });
tile('cactus', px => { grain(px, '#3f8a3a', 18); for (let i = 1; i < 16; i += 4) { px(i,0,'#2b6128',1,16); for (let j = 2; j < 16; j += 5) px(i+1, j, '#e8f0c0'); } });
tile('flower', px => { px(7,8,'#3f8a3a',2,8); px(9,11,'#3f8a3a',3,2); px(5,4,'#e8544a',6,4); px(6,3,'#e8544a',4,6); px(7,5,'#ffe066',2,2); });
tile('tallgrass', px => { for (let i = 1; i < 15; i += 2) { const h = 4 + Math.floor(rnd()*7); px(i, 16-h, shade('#63a944', Math.floor(rnd()*40)-20), 1, h); } });
tile('lamp', px => { grain(px, '#ffe9a3', 20); px(0,0,'#8a6a33',16,2); px(0,14,'#8a6a33',16,2); px(0,0,'#8a6a33',2,16); px(14,0,'#8a6a33',2,16); px(5,5,'#fff9dd',6,6); });
flat('wool', '#e8e6e0', 18);
flat('sandstone', '#d8c28c', 14); flat('gravel', '#85817a', 45);
flat('mossyCobble', '#687c59', 36); flat('obsidian', '#211b35', 16);
tile('bookshelf', px => { grain(px, '#81552f', 14); for (let y=2;y<15;y+=6) { px(1,y,'#b98b51',14,1); px(2,y+1,'#a34d38',3,4); px(6,y+1,'#d7c18a',3,4); px(10,y+1,'#3f6b9b',3,4); } });
tile('hay', px => { grain(px, '#d6b84f', 24); for (let y=3;y<16;y+=4) px(0,y,'#9b7830',16,1); });
tile('pumpkin', px => { grain(px, '#e58a24', 22); for (let x=3;x<16;x+=5) px(x,0,'#a85b1b',1,16); px(5,2,'#f5b443',1,12); });
ore('redstoneOre', '#d72e32'); ore('lapisOre', '#315acb'); ore('diamondOre', '#55e6d9');
flat('farmland','#765137',18);
for (let stage=0;stage<4;stage++) {
  tile('wheat'+stage, px => { const h=3+stage*3; for(let x=5;x<12;x+=3){ px(x,15-h,'#4d8b32',2,h); if(stage===3) px(x-1,15-h,'#e4c34c',4,3); } });
  tile('carrot'+stage, px => { for(let x=5;x<12;x+=3){ px(x,10,'#4d8b32',2,6); if(stage>1) px(x-1,13,'#ed8a27',4,3); } });
  tile('potato'+stage, px => { for(let x=5;x<12;x+=3){ px(x,10,'#477f30',2,6); if(stage>1) px(x-1,13,'#c7a66a',4,3); } });
}
for (let n = 0; n < 4; n++) tile('crack' + n, px => { let s = seed; seed = 99; for (let i = 0; i < (n+1) * 7; i++) { let a = 8, b = 8; for (let k = 0; k < 2 + i % 7; k++) { a += Math.floor(rnd()*3) - 1; b += Math.floor(rnd()*3) - 1; px(a, b, 'rgba(0,0,0,.75)'); } } seed = s; });
const faceTex = (b, f) => { const t = b.tex; return tiles[Array.isArray(t) ? t[f === 2 ? 0 : f === 3 ? 2 : 1] : t]; };

// ---------- значки предметов ----------
const icons = {};
const ART = {
  pickaxe:['...####.....','.##....#....','......hh#...','......h.#...','.....h...#..','....h....#..','...h........','..h.........','.h..........'],
  axe:['.....##.....','....####....','....###h#...','......h##...','.....h......','....h.......','...h........','..h.........','.h..........'],
  shovel:['........##..','.......####.','.......####.','......h.##..','.....h......','....h.......','...h........','..h.........','.h..........'],
  sword:['.........##.','........###.','.......###..','......###...','..h..###....','...h###.....','....h#......','...h.h......','.hh...h.....'],
  armor:['.###....###.','.####..####.','.##########.','...######...','...######...','...######...','...######...','...######...'],
  stick:['........h...','.......h....','......h.....','.....h......','....h.......','...h........','..h.........'],
  lump:['............','....###.....','...#####....','..######....','..#######...','...######...','....###.....'],
  bar:['............','............','....#######.','...#######h.','..#######hh.','..hhhhhhhh..'],
  gem:['.....##.....','....####....','...######...','..########..','...######...','....####....','.....##.....'],
  round:['......h.....','.....h......','...######...','..########..','..########..','..########..','...######...','....#..#....'],
};
const TINT = { wood:'#c09a5e', stone:'#9aa0a3', iron:'#e4e8ea', gold:'#ffd23f', crystal:'#4fe0e6' };
const LOOK = { stick:['stick'], coal:['lump','#333'], raw_iron:['lump','#d5a98a'], raw_gold:['lump','#f0c838'], iron:['bar','#e4e8ea'], gold:['bar','#ffd23f'],
  crystal:['gem','#4fe0e6'], apple:['round','#d8392f'], meat:['lump','#e0707a'], steak:['lump','#8a4a2a'], bread:['bar','#d69a4a'], bone:['stick','#eee'],
  silk:['lump','#f4f4f4'], spore:['lump','#c96ae0'], ember:['gem','#ff8a2a'], coin:['round','#ffd23f'],
  redstone:['lump','#d72e32'], lapis:['gem','#315acb'], diamond:['gem','#55e6d9'], emerald:['gem','#35b66a'],
  flint:['lump','#34383b'], quartz:['gem','#eee9df'], carrot:['lump','#ef8a24'], potato:['lump','#b99a61'], wheat:['bar','#d8b94f'], seed_wheat:['lump','#b9a15b'], baked_potato:['lump','#bd985c'],
  golden_apple:['round','#ffd23f'], arrow:['stick','#ddd'], feather:['stick','#f0eee7'] }; 
function icon(id) {
  if (icons[id]) return icons[id];
  const c = document.createElement('canvas'); c.width = c.height = 48; const q = c.getContext('2d'); q.imageSmoothingEnabled = false;
  const it = ITEMS[id] || {};
  const b = it.block && BLOCKS[it.block];
  const src = t => [t % 16 * TILE, Math.floor(t / 16) * TILE, TILE, TILE];
  if (b && (b.cross || b.door)) q.drawImage(atlas, ...src(faceTex(b, 0)), 4, 4, 40, 40);
  else if (b) {   // кубик в изометрии
    const face = (t, m, dark) => { q.setTransform(...m); q.drawImage(atlas, ...src(t), 0, 0, 16, 16); q.fillStyle = `rgba(0,0,0,${dark})`; if (dark) q.fillRect(0, 0, 16, 16); };
    face(faceTex(b, 2), [1.25, .625, -1.25, .625, 24, 3], 0);
    face(faceTex(b, 4), [1.25, .625, 0, 1.4, 4, 13], .22);
    face(faceTex(b, 0), [1.25, -.625, 0, 1.4, 24, 23], .4);
  } else {
    const [shape, color] = it.tool ? [it.tool, TINT[it.tint]] : it.armor ? ['armor', TINT[it.tint]] : LOOK[id] || ['lump', '#f0f'];
    ART[shape].forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') { q.fillStyle = ch === 'h' ? (shape === 'bar' ? shade(color, -50) : '#7a5530') : shade(color, (i + j) % 3 * 12 - 12); q.fillRect(i*4, j*4 + 6, 4, 4); } }));
  }
  return icons[id] = c.toDataURL();
}

// ---------- WebGL ----------
const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl', { antialias:true, alpha:false, depth:true, powerPreference:'high-performance', preserveDrawingBuffer:false });
if (!gl) { document.body.innerHTML = '<p style="padding:30px">Браузер не поддерживает WebGL.</p>'; throw new Error('no webgl'); }
const VS = `attribute vec3 p;attribute vec2 uv;attribute vec3 l;attribute vec3 col;uniform mat4 vp,model;uniform float day;
varying vec2 v;varying vec3 c;varying float d;
void main(){vec4 w=model*vec4(p/32.,1.);gl_Position=vp*w;v=uv;
float s=pow(.82,15.-l.x*15.)*day;float g=pow(.82,15.-l.y*15.);
vec3 sun=vec3(1.0,.91,.76)*g*step(.01,l.y);vec3 ambient=vec3(.20,.22,.24)*day;c=col*l.z*max(max(vec3(s),sun)+ambient,vec3(.055));d=gl_Position.w;}`;
const FS = `precision mediump float;varying vec2 v;varying vec3 c;varying float d;uniform sampler2D t;uniform vec3 fog;uniform float far,alpha,flash;
void main(){vec4 x=texture2D(t,v);if(x.a<.3)discard;vec3 rgb=mix(x.rgb*c,vec3(1.,.2,.2),flash);
vec3 linearColor=mix(rgb,fog,smoothstep(far*.58,far,d));linearColor=pow(max(linearColor,vec3(0.0)),vec3(.92));gl_FragColor=vec4(linearColor,x.a*alpha);}`;
const prog = gl.createProgram();
for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  gl.attachShader(prog, s);
}
gl.linkProgram(prog); gl.useProgram(prog);
const A = ['p','uv','l','col'].map(n => gl.getAttribLocation(prog, n));
const U = Object.fromEntries(['vp','model','day','fog','far','alpha','flash'].map(n => [n, gl.getUniformLocation(prog, n)]));
A.forEach(a => gl.enableVertexAttribArray(a));
const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);

const STRIDE = 11;
function upload(arr, mesh) {   // arr: массив чисел или уже упакованный ArrayBuffer
  mesh = mesh || { buf:gl.createBuffer(), n:0 };
  const buf = arr instanceof ArrayBuffer ? arr : pack(arr);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
  mesh.n = buf.byteLength / 20; return mesh;
}
const IDENT = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
function draw(mesh, model, mode) {
  if (!mesh.n) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
  [[3,gl.SHORT,false,0],[2,gl.UNSIGNED_SHORT,true,8],[3,gl.UNSIGNED_BYTE,true,12],[3,gl.UNSIGNED_BYTE,true,16]].forEach(([n, type, norm, o], i) => gl.vertexAttribPointer(A[i], n, type, norm, 20, o));
  gl.uniformMatrix4fv(U.model, false, model || IDENT);
  gl.drawArrays(mode === undefined ? gl.TRIANGLES : mode, 0, mesh.n);
}

// ---------- матрицы ----------
function mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i*4+j] += a[k*4+j] * b[i*4+k]; return o; }
const move = (x,y,z) => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]);
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); };
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); };
function perspective(fov, asp, near, far) { const f = 1 / Math.tan(fov/2), r = 1/(near-far); return new Float32Array([f/asp,0,0,0, 0,f,0,0, 0,0,(near+far)*r,-1, 0,0,2*near*far*r,0]); }

// ---------- модели существ (свои) ----------
const hex = h => [(h>>16&255)/255, (h>>8&255)/255, (h&255)/255];
// часть: [ширина, высота, глубина, цвет, x, y, z]; нога/рука качается вокруг верхнего края
const P = (w,h,d,c,x,y,z) => [w,h,d,c,x,y,z];
const legs = (c, x, z, h, w = .18) => [[-x,z],[x,z],[-x,-z],[x,-z]].map(([a,b], i) => ({ y:h, z:b, swing:(i === 0 || i === 3) ? 1 : -1, parts:[P(w,h,w,c,a,-h/2,0)] }));
const biped = (skin, shirt, pants, extra = [], armAngle = 0) => [
  { parts:[P(.55,.7,.3,shirt,0,1.05,0), P(.46,.46,.46,skin,0,1.64,0), P(.08,.07,.02,0x14141c,-.11,1.68,.235), P(.08,.07,.02,0x14141c,.11,1.68,.235), ...extra] },
  ...[-1,1].map(s => ({ y:.7, swing:s, parts:[P(.22,.7,.26,pants,s*.14,-.35,0)] })),
  ...[-1,1].map(s => ({ y:1.38, swing:-s, base:armAngle, parts:[P(.18,.68,.22,skin,s*.38,-.3,0)] })),
];
const MODELS = {
  player:biped(0xe8b48a, 0xd9782f, 0x4a4f57, [P(.5,.14,.5,0x3458c4,0,1.9,0), P(.3,.05,.16,0x3458c4,0,1.86,.3)]),
  villager:biped(0xd29a72, 0x8a4f7d, 0x4a3b2a, [P(.66,.07,.66,0xd9b44a,0,1.9,0), P(.36,.18,.36,0xd9b44a,0,2.02,0), P(.6,.34,.34,0x6d3d62,0,.66,0)]),
  ghoul:biped(0x8ea35a, 0x5b4a6e, 0x3c3444, [P(.2,.06,.02,0x39230f,0,1.52,.235)], -1.35),
  archer:biped(0xd9d4c2, 0x70695c, 0xbcb6a4, [P(.52,.16,.52,0x7a2f2f,0,1.9,0), P(.06,.8,.06,0x6b4a26,.48,1.05,.25)]),
  sheep:[{ parts:[P(.7,.6,1,0xf1eee4,0,.75,0), P(.4,.4,.35,0x4a3d36,0,1.02,.62), P(.45,.12,.38,0xf1eee4,0,1.25,.6), P(.06,.06,.02,0xffffff,-.1,1.07,.8), P(.06,.06,.02,0xffffff,.1,1.07,.8)] }, ...legs(0x4a3d36,.22,.33,.45)],
  hen:[{ parts:[P(.4,.36,.5,0xc9752e,0,.5,0), P(.26,.3,.24,0xe39a4a,0,.82,.28), P(.14,.08,.14,0xf2c037,0,.8,.47), P(.06,.12,.14,0xc4302b,0,1.02,.28), P(.14,.3,.1,0x6e3a18,0,.66,-.28)] }, ...legs(0xf2c037,.1,.05,.32,.06)],
  cow:[{parts:[P(.82,.72,1.12,0xe8e5dc,0,.78,0),P(.42,.5,.4,0xe8e5dc,0,1.02,.58),P(.44,.3,.08,0x282522,0, .68,-.08),P(.28,.22,.08,0x282522,-.2,1.13,.78),P(.28,.22,.08,0x282522,.2,1.13,.78),P(.1,.18,.1,0xeee8d8,-.25,1.25,.52),P(.1,.18,.1,0xeee8d8,.25,1.25,.52)]},...legs(0x51483e,.25,.38,.48)],
  pig:[{parts:[P(.78,.68,1,0xe89b9b,0,.72,0),P(.48,.42,.42,0xe89b9b,0,.98,.58),P(.34,.22,.12,0xd66f79,0,.84,.82),P(.06,.08,.03,0x30252a,-.1,1.06,.81),P(.06,.08,.03,0x30252a,.1,1.06,.81)]},...legs(0x9d626b,.23,.34,.45)],
  wolf:[{parts:[P(.55,.55,.95,0xaaa9a4,0,.72,0),P(.42,.42,.48,0xbab9b2,0,1.05,.48),P(.12,.12,.12,0x262626,-.12,1.12,.7),P(.12,.12,.12,0x262626,.12,1.12,.7),P(.16,.18,.18,0x5b5550,0,.88,.77)]},...legs(0x777671,.18,.3,.42)],
  cat:[{parts:[P(.48,.48,.78,0xd18d4d,0,.68,0),P(.38,.38,.4,0xd18d4d,0,1.02,.4),P(.12,.18,.12,0xd18d4d,-.14,1.27,.38),P(.12,.18,.12,0xd18d4d,.14,1.27,.38),P(.06,.06,.02,0x222222,-.09,1.05,.61),P(.06,.06,.02,0x222222,.09,1.05,.61),P(.12,.12,.55,0xd18d4d,0,.65,-.62)]},...legs(0xd18d4d,.15,.25,.38)],
  horse:[{parts:[P(.62,.85,1.12,0x8b5734,0,.9,0),P(.36,.85,.38,0x8b5734,0,1.45,.52),P(.4,.42,.42,0x9b6944,0,1.92,.58),P(.08,.08,.03,0x17120e,-.1,1.98,.79),P(.08,.08,.03,0x17120e,.1,1.98,.79),P(.18,.75,.2,0x34251d,0,1.48,.3),P(.2,.8,.18,0x34251d,0,1.48,-.62)]},...legs(0x65402a,.22,.38,.72,.13)],
  spider:[{ parts:[P(.8,.45,.8,0x3b2f45,0,.5,-.25), P(.55,.36,.45,0x2a2133,0,.48,.38), P(.1,.1,.02,0xffb020,-.14,.54,.61), P(.1,.1,.02,0xffb020,.14,.54,.61)] },
    ...[-1,1].flatMap(s => [0,1,2,3].map(i => ({ y:.5, z:.35 - i*.27, swing:i%2 ? s : -s, parts:[P(.55,.09,.09,0x2a2133,s*.6,-.02,0), P(.09,.45,.09,0x2a2133,s*.88,-.25,0)] })))],
  puffcap:[{ parts:[P(.4,.75,.4,0xe9dcc0,0,.62,0), P(1,.3,1,0xb04ac2,0,1.12,0), P(.66,.22,.66,0xb04ac2,0,1.37,0), P(.2,.03,.2,0xfff0ff,-.18,1.49,.1), P(.16,.16,.03,0xfff0ff,.3,1.13,.51), P(.08,.12,.02,0x2a1a10,-.09,.78,.21), P(.08,.12,.02,0x2a1a10,.09,.78,.21)] }, ...legs(0xc9b893,.16,.1,.27)],
  wisp:[{ spin:true, parts:[P(.38,.38,.38,0xffd36b,0,1.1,0), P(.12,.3,.12,0xff7a2a,.45,1.1,0), P(.12,.3,.12,0xff7a2a,-.45,1.1,0), P(.12,.3,.12,0xff7a2a,0,1.1,.45), P(.12,.3,.12,0xff7a2a,0,1.1,-.45), P(.14,.14,.14,0xfff4c2,0,1.55,0)] }],
  drowned:biped(0x638d82,0x356b66,0x354c55,[P(.16,.06,.02,0x263e3c,0,1.52,.235)],-1.1),
  guardian:[{parts:[P(.9,.85,.9,0xc17b35,0,.9,0),P(.55,.55,.55,0xe3aa55,0,1.35,0),P(.28,.28,.28,0xff4b35,0,1.37,.31),P(.16,.16,.16,0x263d45,-.18,1.18,.34),P(.16,.16,.16,0x263d45,.18,1.18,.34),P(.12,.45,.12,0x8c542d,-.48,.9,0),P(.12,.45,.12,0x8c542d,.48,.9,0),P(.12,.45,.12,0x8c542d,0,.9,-.48)]}],
  leviathan:[{parts:[P(1.9,1.15,3.2,0x174d63,0,.95,0),P(1.35,.8,1.2,0x237d91,0,1.25,1.45),P(.42,.42,.18,0xff493d,-.42,1.38,2.02),P(.42,.42,.18,0xff493d,.42,1.38,2.02),P(.55,.28,.85,0x0d3448,0,.45,-1.65),P(.22,.95,.3,0x1b6578,-.72,1.55,-.25),P(.22,.95,.3,0x1b6578,.72,1.55,-.25),P(.18,.7,.25,0x1b6578,-.62,1.45,1.15),P(.18,.7,.25,0x1b6578,.62,1.45,1.15),P(.18,.65,.22,0x1b6578,0,1.85,-.85),P(.18,.65,.22,0x1b6578,0,1.85,-.35)]}],
  turtle:[{parts:[P(.9,.35,1.05,0x477b43,0,.65,0),P(.75,.35,.82,0x795b36,0,.88,0),P(.32,.3,.32,0x6a9b50,0,.72,.62),P(.12,.1,.08,0x171b12,-.08,.78,.77),P(.12,.1,.08,0x171b12,.08,.78,.77)]},...legs(0x54894b,.42,.38,.35,.16)],
  dolphin:[{parts:[P(.48,.48,1.35,0x718f9e,0,.85,0),P(.42,.38,.48,0x829eaa,0,.91,.77),P(.08,.08,.06,0x17232b,-.12,.99,.88),P(.08,.08,.06,0x17232b,.12,.99,.88),P(.18,.12,.38,0x718f9e,0,.62,-.72),P(.12,.38,.28,0x718f9e,0,1.15,-.12)]}],
  squid:[{parts:[P(.65,.75,.65,0x765a91,0,.85,0),P(.42,.42,.42,0x9b7bb5,0,1.25,0),P(.09,.1,.05,0xffffff,-.13,1.3,.22),P(.09,.1,.05,0xffffff,.13,1.3,.22),P(.06,.06,.04,0x17121e,-.13,1.3,.25),P(.06,.06,.04,0x17121e,.13,1.3,.25)]},...Array.from({length:8},(_,i)=>({y:.45,z:0,swing:i%2?1:-1,parts:[P(.12,.65,.12,0x765a91,Math.sin(i*Math.PI/4)*.42,-.22,Math.cos(i*Math.PI/4)*.42)]}))],
  mermaid:biped(0xe4b18e,0x287f91,0x24566d,[P(.48,.22,.85,0x36b6a2,0, .35,-.18),P(.12,.65,.18,0x2d9d91,-.22,.1,-.68),P(.12,.65,.18,0x2d9d91,.22,.1,-.68),P(.18,.12,.08,0x48d7c3,0,1.92,.25)]),
};
const modelCache = {};
function model(kind) {
  return modelCache[kind] || (modelCache[kind] = MODELS[kind].map(g => {
    const v = [];
    for (const [w,h,d,c,x,y,z] of g.parts) box(v, x-w/2,y-h/2,z-d/2, x+w/2,y+h/2,z+d/2, hex(c), 0, [1,0]);
    return { ...g, raw:v };
  }));
}
// Освещение модели берётся из клетки, где она стоит: перекрашиваем вершины при изменении.
function drawModel(ent, t, s, g, cam) {
  const groups = model(ent.kind);
  if (ent.kind === 'wisp') g = 1;
  if (!ent.meshes || ent.lit !== s + ',' + g) {
    ent.lit = s + ',' + g;
    ent.meshes = groups.map((gr, n) => { const v = gr.raw.slice(); for (let k = 0; k < v.length; k += STRIDE) { v[k+5] = s; v[k+6] = g; } return upload(v, ent.meshes && ent.meshes[n]); });
  }
  const rx = ent.x - cam[0], ry = ent.y - cam[1], rz = ent.z - cam[2];
  const base = mul(move(rx, ry, rz), rotY(ent.yaw));
  groups.forEach((gr, n) => {
    let m = base;
    if (gr.spin) m = mul(move(rx, ry + Math.sin(t*3)*.15, rz), rotY(t*2));
    if (gr.swing !== undefined) m = mul(m, mul(move(0, gr.y, gr.z || 0), rotX((gr.base || 0) + gr.swing * Math.sin(ent.phase || 0) * (ent.amp || 0) * .7)));
    draw(ent.meshes[n], m);
  });
}
function freeModel(ent) { (ent.meshes || []).forEach(m => gl.deleteBuffer(m.buf)); ent.meshes = null; }

window.R = { gl, canvas, U, tiles, icon, upload, draw, box, faceTex, mul, move, rotX, rotY, perspective, drawModel, freeModel, IDENT };
})();
