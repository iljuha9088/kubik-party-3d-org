'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), WebSocket = require('ws');
const G = require('./public/shared.js');
const { LIMIT, H, B, BLOCKS, ITEMS, RECIPES, TRADES, MERMAID_TRADES, inside, local } = G;
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const SAVES = process.env.KUBIK_SAVES || path.join(__dirname, 'saves');
const DAY = 600, SLOTS = 41;            // 9 ячеек панели + 32 ячейки рюкзака
fs.mkdirSync(SAVES, { recursive: true });

const worlds = new Map();               // загруженные миры
const VERSION = 2;                      // миры v9 были маленькими и не совместимы
const fileOf = id => path.join(SAVES, id + '.json');
function readSave(id) { try { return JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch { return null; } }
function listWorlds() {
  return fs.readdirSync(SAVES).filter(f => f.endsWith('.json')).map(f => readSave(f.slice(0, -5))).filter(w => w && w.v === VERSION)
    .map(({ id, name, mode, created }) => ({ id, name, mode, created })).sort((a, b) => a.created - b.created);
}
function save(w) {
  const data = { v:VERSION, id:w.id, name:w.name, mode:w.mode, seed:w.seed, created:w.created, time:w.time,
    edits:[...w.edits].map(([k, m]) => [k, [...m]]), profiles:w.profiles };
  fs.writeFileSync(fileOf(w.id) + '.tmp', JSON.stringify(data));
  fs.renameSync(fileOf(w.id) + '.tmp', fileOf(w.id));
}
function createWorld(name, mode) {
  const id = 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
  const meta = { v:VERSION, id, name:String(name || 'Новый мир').slice(0, 28), mode:mode === 'creative' ? 'creative' : 'survival',
    seed:(Math.random() * 2 ** 31) | 0, created:Date.now(), time:40, edits:[], profiles:{} };
  fs.writeFileSync(fileOf(id), JSON.stringify(meta));
  return id;
}
function getWorld(id) {
  if (worlds.has(id)) return worlds.get(id);
  if (!/^w[a-z0-9]+$/.test(id)) return null;
  const s = readSave(id); if (!s) return null;
  if (s.v !== VERSION) return null;
  const w = { ...s, edits:new Map(s.edits.map(([k, list]) => [k, new Map(list)])), players:new Map(), mobs:new Map(), nextMob:1 };
  w.world = new G.World((cx, cz) => {
    const data = G.generateChunk(w.seed, cx, cz);
    for (const [i, v] of w.edits.get(cx + ',' + cz) || []) data[i] = v;
    return data;
  });
  worlds.set(id, w);
  return w;
}

const get = (w, x, y, z) => inside(x, y, z) ? w.world.get(x, y, z) : B.air;
function setBlock(w, x, y, z, v) {
  if (!inside(x, y, z)) return;
  w.world.set(x, y, z, v);
  const k = (x >> 4) + ',' + (z >> 4);
  if (!w.edits.has(k)) w.edits.set(k, new Map());
  w.edits.get(k).set(local(x, y, z), v);
  broadcast(w, { t:'block', x, y, z, v });
}
function surface(w, x, z) { for (let y = H - 1; y > 0; y--) { const b = BLOCKS[get(w, x, y, z)]; if (b.solid && b.key !== 'leaves') return y + 1; } return H - 1; }

// ---------- инвентарь ----------
const stackMax = id => ITEMS[id].max || 64;
const count = (p, id) => p.inv.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0);
function give(p, id, n) {
  for (const s of p.inv) if (n && s && s.id === id && s.n < stackMax(id)) { const k = Math.min(n, stackMax(id) - s.n); s.n += k; n -= k; }
  for (let i = 0; i < SLOTS && n; i++) if (!p.inv[i]) { const k = Math.min(n, stackMax(id)); p.inv[i] = { id, n:k }; n -= k; }
  return n;                               // сколько не поместилось
}
function take(p, id, n) {
  for (let i = SLOTS - 1; i >= 0 && n; i--) { const s = p.inv[i]; if (s && s.id === id) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (!s.n) p.inv[i] = null; } }
}
// Обмен выполняется целиком или не выполняется вовсе.
function exchange(p, cost, gain) {
  if (Object.entries(cost).some(([k, n]) => count(p, k) < n)) return 'Не хватает ресурсов';
  const before = JSON.stringify(p.inv);
  for (const [k, n] of Object.entries(cost)) take(p, k, n);
  for (const [k, n] of Object.entries(gain)) if (give(p, k, n)) { p.inv = JSON.parse(before); return 'Нет места в рюкзаке'; }
  return null;
}
const armorOf = p => Math.max(0, ...p.inv.map(s => (s && ITEMS[s.id] && ITEMS[s.id].armor) || 0));
const airBonusOf = p => p.inv.reduce((n, s) => n + ((s && ITEMS[s.id] && ITEMS[s.id].airBonus) || 0), 0);
const send = (ws, o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
function broadcast(w, o, except) { for (const p of w.players.values()) if (p !== except) send(p.ws, o); }
const notice = (p, text) => send(p.ws, { t:'notice', text });
const stats = (w, p) => send(p.ws, { t:'stats', hp:p.hp, food:p.food, air:p.air, armor:armorOf(p), inv:p.inv, mode:w.mode });
const pub = p => ({ id:p.id, name:p.name, x:p.x, y:p.y, z:p.z, yaw:p.yaw });

function spawnPoint(w) { return { x:.5, y:surface(w, 0, 0), z:.5 }; }
function hurt(w, p, dmg, why, pierce) {
  if (w.mode === 'creative' || p.dead) return;
  if (!pierce) dmg = Math.max(1, Math.round(dmg * (1 - armorOf(p) / 20)));
  p.hp = Math.max(0, p.hp - dmg);
  send(p.ws, { t:'hurt' });
  if (!p.hp) {
    p.dead = true;
    send(p.ws, { t:'dead', why });
    broadcast(w, { t:'chat', name:'Игра', text:`${p.name}: ${why}` });
  }
  stats(w, p);
}

// ---------- существа ----------
const MOBS = {
  sheep:{ hp:6, speed:1.2, drop:['meat',2] }, hen:{ hp:3, speed:1.3, drop:['meat',1] }, cow:{ hp:10, speed:1, drop:['meat',3] }, pig:{ hp:8, speed:1.1, drop:['meat',2] },
  ghoul:{ hp:10, speed:2.2, hostile:true, dmg:3, drop:['coin',1] },
  archer:{ hp:8, speed:1.8, hostile:true, dmg:2, range:11, drop:['bone',2] },
  spider:{ hp:8, speed:3, hostile:true, dmg:2, drop:['silk',2] },
  puffcap:{ hp:8, speed:2, hostile:true, dmg:9, boom:true, drop:['spore',2] },
  wisp:{ hp:12, speed:2.6, hostile:true, dmg:4, fly:true, drop:['ember',1] },
  drowned:{ hp:16, speed:1.55, hostile:true, dmg:3, drop:['nautilus_shell',1], aquatic:true },
  guardian:{ hp:30, speed:1.2, hostile:true, dmg:5, range:13, drop:['prismarine_shard',3], aquatic:true },
  leviathan:{ hp:120, speed:1.65, hostile:true, dmg:8, boss:true, drop:['heart_of_sea',1], aquatic:true },
  villager:{ hp:999, speed:.6 }, wolf:{ hp:8, speed:1.8, drop:['meat',1] }, cat:{ hp:6, speed:1.4, drop:['meat',1] }, horse:{ hp:18, speed:2.4, drop:['meat',1] },
  turtle:{ hp:12, speed:.55, drop:['turtle_scute',1], aquatic:true }, dolphin:{ hp:10, speed:2.4, drop:['fish',2], aquatic:true }, squid:{ hp:8, speed:.8, drop:['ink_sac',2], aquatic:true },
  mermaid:{ hp:24, speed:1.15, aquatic:true, drop:['mermaid_scale',1] },
};
function addMob(w, kind, x, y, z, name) {
  const id = w.nextMob++;
  w.mobs.set(id, { id, kind, x, y, z, hx:x, hz:z, vy:0, yaw:Math.random() * 6.28, hp:MOBS[kind].hp, cd:0, walk:0, name });
}
function spawnMob(w, hostile) {
  for (let tries = 0; tries < 30; tries++) {
    const list = [...w.players.values()];
    if (!list.length) return;
    const base = list[Math.floor(Math.random() * list.length)];
    const a = Math.random() * 6.28, d = 18 + Math.random() * 25;
    const x = Math.floor(base.x + Math.cos(a) * d), z = Math.floor(base.z + Math.sin(a) * d);
    if (Math.abs(x) > LIMIT - 3 || Math.abs(z) > LIMIT - 3) continue;
    const y = surface(w, x, z), ground = get(w, x, y - 1, z);
    if (y >= H - 2) continue;
    const submerged = get(w, x, Math.max(1,y-1), z) === B.water || get(w,x,y,z) === B.water;
    if (!hostile && !submerged && ground !== B.grass && ground !== B.snow) continue;
    const kinds = hostile ? (submerged ? (Math.random() < .025 && ![...w.mobs.values()].some(m => m.kind === 'leviathan') ? ['leviathan'] : ['drowned','drowned','guardian']) : ['ghoul','ghoul','archer','spider','puffcap','wisp']) : (submerged ? ['turtle','turtle','dolphin','squid','squid','mermaid'] : ['sheep','sheep','hen','cow','pig','wolf','cat','horse']);
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const mob = addMob(w, kind, x + .5, y, z + .5);
    if (MOBS[kind].boss) broadcast(w, { t:'chat', name:'Океан', text:'Пробудился ЛЕВИАФАН! Победите морского босса и получите Сердце моря!' });
    return mob;
  }
}
const distToPlayers = (w, x, z) => Math.min(Infinity, ...[...w.players.values()].map(p => Math.hypot(p.x - x, p.z - z)));
function populate(w) {
  for (const [id, m] of w.mobs) if (distToPlayers(w, m.x, m.z) > 90) w.mobs.delete(id);
  for (const p of w.players.values()) {
    const v = G.villageNear(Math.floor(p.x), Math.floor(p.z), w.seed);
    if (!v || Math.hypot(p.x - v.x, p.z - v.z) > 60) continue;
    for (const [name, dx, dz] of [['Фермер',-8,-5], ['Кузнец',8,-5], ['Торговец',1,-10]]) {
      const x = v.x + dx, z = v.z + dz;
      if (![...w.mobs.values()].some(m => m.name === name && m.hx === x + .5 && m.hz === z + .5))
        addMob(w, 'villager', x + .5, surface(w, x, z), z + .5, name);
    }
  }
}
function unloadChunks(w) {
  for (const c of w.world.chunks.values())
    if (![...w.players.values()].some(p => Math.abs(c.cx - (Math.floor(p.x) >> 4)) <= 7 && Math.abs(c.cz - (Math.floor(p.z) >> 4)) <= 7)) w.world.drop(c.cx, c.cz);
}
const isNight = w => (w.time % DAY) > DAY * .6;
function canSee(w, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dy, dz) * 2);
  for (let i = 1; i < n; i++) { const t = i / n; if (BLOCKS[get(w, Math.floor(a.x + dx*t), Math.floor(a.y + 1.4 + dy*t), Math.floor(a.z + dz*t))].opaque && get(w, Math.floor(a.x+dx*t), Math.floor(a.y+1.4+dy*t), Math.floor(a.z+dz*t))) return false; }
  return true;
}
function tickMobs(w, dt) {
  const alive = [...w.players.values()].filter(p => !p.dead);
  for (const m of w.mobs.values()) {
    if ([...w.players.values()].some(p=>p.mounted===m.id)) continue;
    const def = MOBS[m.kind];
    let target = null, dist = 18;
    if (def.hostile && w.mode !== 'creative') for (const p of alive) { const d = Math.hypot(p.x-m.x, p.y-m.y, p.z-m.z); if (d < dist) { dist = d; target = p; } }
    m.cd = Math.max(0, m.cd - dt);
    let speed = 0;
    if (target) {
      m.yaw = Math.atan2(target.x - m.x, target.z - m.z);
      const sees = canSee(w, m, target);
      speed = def.range && dist < 7 && sees ? 0 : def.speed;
      if (def.boss) {
        if (dist < 5.5 && !m.cd) {
          m.cd = 3.8;
          broadcast(w, { t:'shot', from:[m.x,m.y+1.1,m.z], to:[target.x,target.y+1,target.z] });
          for (const p of alive) if (Math.hypot(p.x-m.x,p.y-m.y,p.z-m.z) < 5.5) hurt(w,p,def.dmg,'поражён ударной волной Левиафана');
        }
      } else if (def.range) {
        if (dist < def.range && sees && !m.cd) { m.cd = 2.2; broadcast(w, { t:'shot', from:[m.x, m.y+1.4, m.z], to:[target.x, target.y+1.2, target.z] }); if (Math.random() < .7) hurt(w, target, def.dmg, 'подстрелен лучником'); }
      } else if (dist < 1.5 && !m.cd && sees) {
        if (def.boom) { explode(w, m); continue; }
        m.cd = 1.2; hurt(w, target, def.dmg, 'побеждён монстром');
      }
    } else {
      if (Math.random() < dt * .4) { m.walk = 1 + Math.random() * 2; m.yaw = Math.random() * 6.28; }
      if (m.kind === 'villager' && Math.hypot(m.x-m.hx, m.z-m.hz) > 2) { m.yaw = Math.atan2(m.hx-m.x, m.hz-m.z); m.walk = 1; }
      if (m.walk > 0) { m.walk -= dt; speed = def.speed * .6; }
    }
    const dx = Math.sin(m.yaw) * speed * dt, dz = Math.cos(m.yaw) * speed * dt;
    const bx = G.moveAxis(w.world, m, 'x', dx, .3, 1.6), bz = G.moveAxis(w.world, m, 'z', dz, .3, 1.6);
    if (def.aquatic) { const want = Math.max(1, Math.min(H-2, m.y + Math.sin(Date.now()/700 + m.id)*.5)); G.moveAxis(w.world,m,'y',(want-m.y)*Math.min(1,dt*2),.3,1.2); }
    else if (def.fly) { const want = target ? target.y + .6 : surface(w, Math.floor(m.x), Math.floor(m.z)) + 1; G.moveAxis(w.world, m, 'y', Math.sign(want - m.y) * Math.min(Math.abs(want - m.y), 2*dt), .3, 1.6); }
    else {
      const wet = get(w, Math.floor(m.x), Math.floor(m.y), Math.floor(m.z)) === B.water;
      m.vy = wet ? 1.5 : Math.max(-20, m.vy - 22 * dt);
      const onGround = G.collides(w.world, m.x, m.y - .05, m.z, .3, 1.6);
      if ((bx || bz) && onGround && speed) m.vy = 7.5;
      if (G.moveAxis(w.world, m, 'y', m.vy * dt, .3, 1.6)) m.vy = 0;
    }
  }
}
function growCrops(w) {
  const stages = [[B.wheat_0,B.wheat_1,B.wheat_2,B.wheat_3],[B.carrot_crop_0,B.carrot_crop_1,B.carrot_crop_2,B.carrot_crop_3],[B.potato_crop_0,B.potato_crop_1,B.potato_crop_2,B.potato_crop_3]];
  for (const c of w.world.chunks.values()) {
    for (let i=0;i<c.data.length;i++) {
      const id=c.data[i]; let family=null, stage=-1;
      for (const arr of stages) { const n=arr.indexOf(id); if(n>=0){family=arr;stage=n;break;} }
      if (!family || stage>=3 || Math.random()>.18) continue;
      const x=c.cx*16+(i&15), z=c.cz*16+((i>>4)&15), y=i>>8;
      if (get(w,x,y-1,z)!==B.farmland) continue;
      const wet=[[1,0],[ -1,0],[0,1],[0,-1]].some(([dx,dz])=>get(w,x+dx,y-1,z+dz)===B.water);
      if (wet || Math.random()<.25) setBlock(w,x,y,z,family[stage+1]);
    }
  }
}

function explode(w, m) {
  w.mobs.delete(m.id);
  broadcast(w, { t:'boom', x:m.x, y:m.y + .5, z:m.z });
  for (let dx=-2; dx<=2; dx++) for (let dy=-2; dy<=2; dy++) for (let dz=-2; dz<=2; dz++) {
    if (dx*dx + dy*dy + dz*dz > 6) continue;
    const x = Math.floor(m.x)+dx, y = Math.floor(m.y)+dy, z = Math.floor(m.z)+dz, b = get(w, x, y, z);
    if (b && b !== B.bedrock && b !== B.water) setBlock(w, x, y, z, B.air);
  }
  for (const p of w.players.values()) { const d = Math.hypot(p.x-m.x, p.y-m.y, p.z-m.z); if (d < 4) hurt(w, p, Math.ceil(MOBS.puffcap.dmg * (1 - d/4)), 'взорван грибом-пыхтуном'); }
}

// ---------- действия игрока ----------
const near = (p, x, y, z, r = 7) => Math.hypot(x - p.x, y - (p.y + 1.6), z - p.z) <= r;
function stationNear(w, p, kind) {
  for (let dx=-4; dx<=4; dx++) for (let dy=-2; dy<=3; dy++) for (let dz=-4; dz<=4; dz++)
    if (get(w, Math.floor(p.x)+dx, Math.floor(p.y)+dy, Math.floor(p.z)+dz) === B[kind]) return true;
  return false;
}
const int = v => Number.isInteger(v) ? v : -1;
const slotOk = i => Number.isInteger(i) && i >= 0 && i < SLOTS;

const handlers = {
  move(w, p, m) {
    if (p.dead || ![m.x, m.y, m.z, m.yaw].every(Number.isFinite)) return;
    const edge = LIMIT - .3;
    p.x = Math.min(edge, Math.max(-edge, m.x)); p.y = Math.min(H+20, Math.max(0, m.y)); p.z = Math.min(edge, Math.max(-edge, m.z)); p.yaw = m.yaw;
    if (p.mounted) { const horse=w.mobs.get(p.mounted); if (horse && horse.kind==='horse' && horse.tamed && horse.owner===p.id) { horse.x=p.x; horse.z=p.z; horse.y=Math.max(0,p.y-1.1); horse.yaw=p.yaw; horse.walk=Math.hypot(m.x-(p.lastX??m.x),m.z-(p.lastZ??m.z))>.02?1:0; } else p.mounted=null; } p.lastX=p.x; p.lastZ=p.z;
    for (const q of w.players.values()) if (q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 200) send(q.ws, { t:'move', p:pub(p) });
  },
  dismount(w,p) { if (p.mounted) { p.mounted=null; notice(p,'Ты слез с лошади'); } },
  fall(w, p, m) { if (Number.isFinite(m.h) && m.h > 3) hurt(w, p, Math.floor(Math.min(m.h, 40) - 3), 'разбился', true); },
  break(w, p, m) {
    const x = int(m.x), y = int(m.y), z = int(m.z), id = get(w, x, y, z), b = BLOCKS[id];
    if (p.dead || !id || b.liquid || !inside(x, y, z) || !near(p, x+.5, y+.5, z+.5)) return;
    if (w.mode !== 'creative') {
      if (b.hard === Infinity) return;
      const held = p.inv[int(m.slot)], tool = held && ITEMS[held.id];
      const ok = !b.tier || (tool && tool.tool === b.tool && tool.tier >= b.tier);
      let drop = b.drop === undefined ? b.key : b.drop;
      if (b.key === 'leaves') drop = Math.random() < .08 ? 'apple' : null;
      if (b.key === 'tallgrass' && Math.random() < .28) give(p, 'seed_wheat', 1);
      if (b.key === 'wheat_3') { give(p, 'seed_wheat', 1 + (Math.random() < .5 ? 1 : 0)); }
      if (b.key === 'carrot_crop_3' || b.key === 'potato_crop_3') { if (Math.random() < .25) give(p, b.key.startsWith('carrot') ? 'carrot' : 'potato', 1); }
      if (b.key === 'gravel' && Math.random() < .12) give(p, 'flint', 1);
      if (b.key === 'treasure_chest') {
        give(p, 'heart_of_sea', 1);
        give(p, 'nautilus_shell', 2 + Math.floor(Math.random()*3));
        if (Math.random()<.35) give(p,'trident',1);
        if (Math.random()<.8) give(p,'prismarine_shard',2 + Math.floor(Math.random()*5));
        if (Math.random()<.18) give(p,'turtle_scute',1);
      }
      if (ok && drop && give(p, drop, 1)) notice(p, 'Рюкзак полон');
    }
    const water = y <= G.SEA && [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0]].some(([a,c,d]) => get(w, x+a, y+c, z+d) === B.water);
    setBlock(w, x, y, z, water ? B.water : B.air);
    if (b.door) for (const dy of [1, -1]) if (BLOCKS[get(w, x, y+dy, z)].door) setBlock(w, x, y+dy, z, B.air);
    const above = BLOCKS[get(w, x, y+1, z)];
    if (above.cross) setBlock(w, x, y+1, z, B.air);
    stats(w, p);
  },
  place(w, p, m) {
    const x = int(m.x), y = int(m.y), z = int(m.z), s = slotOk(m.slot) && p.inv[m.slot];
    const item = s && ITEMS[s.id];
    if (p.dead || !item || !item.block || !inside(x, y, z) || !near(p, x+.5, y+.5, z+.5)) return;
    const b = BLOCKS[item.block], free = v => v === B.air || v === B.water || v === B.tallgrass;
    if (item.block === B.boat) { if (get(w,x,y,z)!==B.water || !near(p,x+.5,y+.5,z+.5)) return; }
    else if (!free(get(w, x, y, z)) || (b.door && !free(get(w, x, y+1, z)))) return;
    if (b.solid) {                                  // нельзя ставить блок внутрь игрока
      const hit = q => q.x+.3 > x && q.x-.3 < x+1 && q.z+.3 > z && q.z-.3 < z+1 && q.y+1.8 > y && q.y < y+(b.door ? 2 : 1);
      if ([...w.players.values()].some(hit)) return;
    }
    if (b.cross && !BLOCKS[get(w, x, y-1, z)].solid) return;
    setBlock(w, x, y, z, item.block);
    if (b.door) setBlock(w, x, y+1, z, item.block);
    if (w.mode !== 'creative') { s.n--; if (!s.n) p.inv[m.slot] = null; stats(w, p); }
  },
  till(w, p, m) {
    const x=int(m.x), y=int(m.y), z=int(m.z), s=slotOk(m.slot) && p.inv[m.slot], tool=s && ITEMS[s.id];
    if (p.dead || !tool || tool.tool !== 'hoe' || !near(p,x+.5,y+.5,z+.5) || !inside(x,y,z)) return;
    if (![B.grass,B.dirt].includes(get(w,x,y,z)) || get(w,x,y+1,z) !== B.air) return;
    setBlock(w,x,y,z,B.farmland); if (w.mode !== 'creative') { s.n--; if (!s.n) p.inv[m.slot]=null; stats(w,p); }
  },
  plant(w,p,m) {
    const x=int(m.x), y=int(m.y), z=int(m.z), s=slotOk(m.slot) && p.inv[m.slot];
    if (p.dead || !s || !near(p,x+.5,y+.5,z+.5) || get(w,x,y,z)!==B.farmland || get(w,x,y+1,z)!==B.air) return;
    const crop = s.id==='seed_wheat' ? B.wheat_0 : s.id==='carrot' ? B.carrot_crop_0 : s.id==='potato' ? B.potato_crop_0 : 0;
    if (!crop) return; setBlock(w,x,y+1,z,crop);
    if (w.mode!=='creative') { s.n--; if (!s.n) p.inv[m.slot]=null; stats(w,p); }
  },
  ride(w,p,m) {
    const horse=w.mobs.get(m.id), s=slotOk(m.slot) && p.inv[m.slot];
    if (p.dead || !horse || horse.kind!=='horse' || !horse.tamed || horse.owner!==p.id || !near(p,horse.x,horse.y+1,horse.z,5)) return;
    if (p.mounted===horse.id) { p.mounted=null; notice(p,'Ты слез с лошади'); return; }
    if (p.mounted) return notice(p,'Сначала слезь с текущего животного');
    if (!s || s.id!=='saddle') return notice(p,'Для езды нужно седло');
    p.mounted=horse.id; notice(p,'Ты оседлал лошадь! Двигайся клавишами WASD, Shift — слезть');
  },
  tame(w,p,m) {
    const mob=w.mobs.get(m.id), s=slotOk(m.slot) && p.inv[m.slot];
    if (!mob || !s || p.dead || !near(p,mob.x,mob.y+1,mob.z,5)) return;
    const bait={wolf:'bone',cat:'fish',horse:'apple'}[mob.kind];
    if (!bait || s.id!==bait) return;
    if (mob.tamed) return notice(p,'Это животное уже приручено');
    if (w.mode!=='creative') { s.n--; if(!s.n)p.inv[m.slot]=null; }
    if (Math.random() < (mob.kind==='horse'?.55:.4)) { mob.tamed=true; mob.owner=p.id; notice(p, mob.kind==='horse'?'Лошадь приручена!':'Животное приручено!'); }
    else notice(p,'Животное пока не доверяет тебе. Попробуй ещё раз.');
    stats(w,p);
  },
  feed(w,p,m) {
    const mob=w.mobs.get(m.id), s=slotOk(m.slot) && p.inv[m.slot];
    if (!mob || !s || p.dead || !near(p,mob.x,mob.y+1,mob.z,5)) return;
    const foodFor={sheep:'wheat',cow:'wheat',pig:'carrot',hen:'seed_wheat'}[mob.kind];
    if (!foodFor || s.id!==foodFor) return;
    const now=Date.now(); if (mob.loveUntil>now) return notice(p,'Это животное уже готово к размножению');
    const mate=[...w.mobs.values()].find(q=>q.id!==mob.id && q.kind===mob.kind && q.loveUntil>now && Math.hypot(q.x-mob.x,q.z-mob.z)<5);
    if (w.mode!=='creative') { s.n--; if(!s.n)p.inv[m.slot]=null; }
    mob.loveUntil=now+30000;
    if (mate) { const child=addMob(w,mob.kind,(mob.x+mate.x)/2,surface(w,Math.floor((mob.x+mate.x)/2),Math.floor((mob.z+mate.z)/2)),(mob.z+mate.z)/2); mob.loveUntil=0; mate.loveUntil=0; if(child) { const born=[...w.mobs.values()].find(q=>q.id===w.nextMob-1); if(born) born.babyUntil=now+60000; } notice(p,'Появился детёныш!'); }
    else notice(p,'Животное готово к размножению — найди ему пару');
    stats(w,p);
  },
  door(w, p, m) {
    const x = int(m.x), y = int(m.y), z = int(m.z), id = get(w, x, y, z);
    if (!BLOCKS[id].door || !near(p, x+.5, y+.5, z+.5)) return;
    const next = id === B.door ? B.door_open : B.door;
    for (const dy of [-1, 0, 1]) if (get(w, x, y+dy, z) === id) setBlock(w, x, y+dy, z, next);
  },
  // click: 0 — взять/положить стопку, 1 — половина/один предмет
  slot(w, p, m) {
    if (!slotOk(m.from) || !slotOk(m.to) || m.from === m.to) return;
    const a = p.inv[m.from], b = p.inv[m.to];
    if (!a) return;
    const n = m.half ? Math.ceil(a.n / 2) : a.n;
    if (!b) { p.inv[m.to] = { id:a.id, n }; a.n -= n; }
    else if (b.id === a.id) { const k = Math.min(n, stackMax(a.id) - b.n); b.n += k; a.n -= k; }
    else if (!m.half) { p.inv[m.to] = a; p.inv[m.from] = b; }
    if (p.inv[m.from] && !p.inv[m.from].n) p.inv[m.from] = null;
    stats(w, p);
  },
  creative(w, p, m) {
    if (w.mode !== 'creative' || !Object.hasOwn(ITEMS, m.item) || !slotOk(m.slot)) return;
    p.inv[m.slot] = { id:m.item, n:stackMax(m.item) }; stats(w, p);
  },
  craft(w, p, m) {
    const r = RECIPES[int(m.id)]; if (!r || p.dead) return;
    if (w.mode !== 'creative' && r.station && !stationNear(w, p, r.station)) return notice(p, r.station === 'table' ? 'Нужен верстак рядом' : 'Нужна печь рядом');
    const err = w.mode === 'creative' ? (give(p, r.out, r.n) ? 'Нет места в рюкзаке' : null) : exchange(p, r.cost, { [r.out]:r.n });
    if (err) return notice(p, err);
    notice(p, 'Создано: ' + ITEMS[r.out].name); stats(w, p);
  },
  fish(w,p,m) {
    const slot=int(m.slot), rod=slotOk(slot) && p.inv[slot];
    if (!rod || rod.id!=='fishing_rod' || p.dead || !near(p,int(m.x)+.5,int(m.y)+.5,int(m.z)+.5,8)) return;
    const water=G.getBlock ? G.getBlock(w.world,int(m.x),int(m.y),int(m.z)) : w.world.get(int(m.x),int(m.y),int(m.z));
    if (water!==B.water) return notice(p,'Забрось удочку в воду');
    if (Date.now()-(p.lastFish||0)<1800) return;
    p.lastFish=Date.now();
    const roll=Math.random(), id=roll<.72?'fish':roll<.94?'salmon':'silk';
    const n=id==='silk'?1:1; give(p,id,n); notice(p,id==='fish'?'Поймана рыба!':id==='salmon'?'Пойман лосось!':'Из воды досталась паутина'); stats(w,p);
  },
  eat(w, p, m) {
    const s = slotOk(m.slot) && p.inv[m.slot], food = s && ITEMS[s.id].food;
    if (!food || p.dead || p.food >= 20) return;
    p.food = Math.min(20, p.food + food); s.n--; if (!s.n) p.inv[m.slot] = null; stats(w, p);
  },
  hit(w, p, m) {
    const mob = w.mobs.get(m.id); if (!mob || p.dead || !near(p, mob.x, mob.y+1, mob.z, 5)) return;
    if (mob.kind === 'villager') return send(p.ws, { t:'trade', id:mob.id, name:mob.name, offers:TRADES });
    if (mob.kind === 'mermaid') return send(p.ws, { t:'trade', id:mob.id, name:'Русалка — морские поручения', offers:MERMAID_TRADES });
    if (p.swing > Date.now() - 300) return; p.swing = Date.now();
    const held = p.inv[int(m.slot)];
    mob.hp -= (held && ITEMS[held.id].damage) || 1;
    G.moveAxis(w.world, mob, 'x', Math.sign(mob.x - p.x) * .5, .3, 1.6); G.moveAxis(w.world, mob, 'z', Math.sign(mob.z - p.z) * .5, .3, 1.6);
    mob.vy = 4;
    broadcast(w, { t:'mobhurt', id:mob.id });
    if (mob.hp <= 0) { const [id, n] = MOBS[mob.kind].drop; w.mobs.delete(mob.id); give(p, id, n); if (mob.kind === 'hen' && Math.random() < .8) give(p, 'feather', 1); notice(p, `+${n} ${ITEMS[id].name}`); if (MOBS[mob.kind].boss) broadcast(w, { t:'chat', name:'Океан', text:`${p.name} победил ЛЕВИАФАНА! Сердце моря найдено!` }); stats(w, p); }
  },
  trade(w, p, m) {
    const v = w.mobs.get(m.id);
    const offers = v && v.kind === 'mermaid' ? MERMAID_TRADES : TRADES;
    const o = offers[int(m.offer)];
    if (!v || !['villager','mermaid'].includes(v.kind) || !o || !near(p, v.x, v.y+1, v.z, 6)) return;
    const err = exchange(p, o.give, o.get);
    notice(p, err || 'Сделка совершена'); stats(w, p);
  },
  respawn(w, p) { if (!p.dead) return; Object.assign(p, spawnPoint(w), { hp:20, food:20, air:10, dead:false }); send(p.ws, { t:'tp', x:p.x, y:p.y, z:p.z }); stats(w, p); },
  mode(w, p) {
    if (!p.host) return notice(p, 'Режим меняет только хозяин сервера');
    w.mode = w.mode === 'creative' ? 'survival' : 'creative';
    for (const q of w.players.values()) { stats(w, q); notice(q, w.mode === 'creative' ? 'Творческий режим' : 'Режим выживания'); }
  },
  chunks(w, p, m) {
    if (!Array.isArray(m.list) || m.list.length > 64) return;
    const list = m.list.filter(c => Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]))
      .map(([cx, cz]) => [cx, cz, [...(w.edits.get(cx + ',' + cz) || [])]]);
    send(p.ws, { t:'chunks', list });
  },
  chat(w, p, m) {
    if (typeof m.text !== 'string' || !m.text.trim()) return;
    if (m.text.startsWith('/tp ')) {
      const [x, z] = m.text.slice(4).trim().split(/\s+/).map(Number);
      if (!p.host) return notice(p, 'Телепорт доступен только хозяину');
      if (!Number.isFinite(x) || !Number.isFinite(z) || p.dead) return notice(p, 'Пример: /tp 1000 -5000');
      const lim = LIMIT - 4, bx = Math.floor(Math.max(-lim, Math.min(lim, x))), bz = Math.floor(Math.max(-lim, Math.min(lim, z)));
      Object.assign(p, { x:bx + .5, y:surface(w, bx, bz) + .1, z:bz + .5 });
      return send(p.ws, { t:'tp', x:p.x, y:p.y, z:p.z });
    }
    broadcast(w, { t:'chat', name:p.name, text:m.text.slice(0, 120) });
  },
};

// ---------- сеть ----------
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  const name = (req.url || '/').split('?')[0].slice(1) || 'index.html';
  if (!['index.html', 'shared.js', 'geom.js', 'render.js', 'worker.js', 'game.js'].includes(name)) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type':TYPES[path.extname(name)], 'Cache-Control':'no-store' });
  fs.createReadStream(path.join(PUBLIC, name)).pipe(res);
});
const wss = new WebSocket.Server({
  server, maxPayload:4096,
  // только страницы самой игры, а не посторонние сайты в браузере
  verifyClient:({ origin, req }) => { try { return !origin || new URL(origin).host === req.headers.host; } catch { return false; } },
});
let nextId = 1;
wss.on('connection', (ws, req) => {
  const host = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  let w = null, p = null;
  const menu = () => send(ws, { t:'worlds', list:listWorlds(), host });
  menu();
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (w) { if (Object.hasOwn(handlers, m.t)) handlers[m.t](w, p, m); return; }
    if (m.t === 'create' && host) { createWorld(m.name, m.mode); return menu(); }
    if (m.t === 'delete' && host && typeof m.id === 'string' && /^w[a-z0-9]+$/.test(m.id) && !worlds.get(m.id)?.players.size) { worlds.delete(m.id); fs.rmSync(fileOf(m.id), { force:true }); return menu(); }
    if (m.t !== 'join') return;
    const world = getWorld(String(m.world));
    if (!world) return menu();
    if (world.players.size >= 10) return send(ws, { t:'notice', text:'Мир заполнен: максимум 10 игроков' });
    const name = String(m.name || 'Игрок').trim().slice(0, 16) || 'Игрок';
    if ([...world.players.values()].some(q => q.name === name)) return send(ws, { t:'notice', text:'Это имя уже занято' });
    w = world;
    const saved = Object.hasOwn(w.profiles, name) ? w.profiles[name] : null;
    p = { ...spawnPoint(w), yaw:0, hp:20, food:20, air:10, inv:Array(SLOTS).fill(null), ...saved, id:nextId++, name, ws, host, dead:false, tick:0 };
    if (p.hp <= 0) Object.assign(p, spawnPoint(w), { hp:20, food:20 });
    w.players.set(p.id, p);
    send(ws, { t:'init', id:p.id, seed:w.seed, time:w.time, x:p.x, y:p.y, z:p.z, yaw:p.yaw, host,
      players:[...w.players.values()].filter(q => q !== p).map(pub) });
    stats(w, p);
    broadcast(w, { t:'move', p:pub(p) }, p);
    broadcast(w, { t:'chat', name:'Игра', text:name + ' заходит в мир' });
  });
  ws.on('close', () => {
    if (!w) return;
    remember(w, p); w.players.delete(p.id);
    broadcast(w, { t:'leave', id:p.id });
    save(w);
    if (!w.players.size) worlds.delete(w.id);
  });
  ws.on('error', () => {});
});
function remember(w, p) {
  const { x, y, z, yaw, hp, food, air, inv } = p;
  Object.defineProperty(w.profiles, p.name, { value:{ x, y, z, yaw, hp, food, air, inv }, writable:true, enumerable:true, configurable:true });
}

const STEP = .1;
let spawnClock = 0, cropClock = 0;
setInterval(() => {
  spawnClock += STEP; cropClock += STEP;
  for (const w of worlds.values()) {
    if (!w.players.size) continue;
    w.time += STEP;
    tickMobs(w, STEP);
    if (cropClock >= 8) growCrops(w);
    const night = isNight(w);
    if (spawnClock >= 3) {
      populate(w); unloadChunks(w);
      const mobs = [...w.mobs.values()];
      if (night && w.mode !== 'creative' && mobs.filter(m => MOBS[m.kind].hostile).length < 12) spawnMob(w, true);
      if (!night) { const h = mobs.find(m => MOBS[m.kind].hostile); if (h) w.mobs.delete(h.id); if (mobs.filter(m => ['sheep','hen','cow','pig'].includes(m.kind)).length < 20) spawnMob(w, false); if (mobs.filter(m => ['turtle','dolphin','squid'].includes(m.kind)).length < 12 && Math.random() < .35) spawnMob(w, false); }
    }
    for (const p of w.players.values()) {
      if (p.dead || w.mode === 'creative') continue;
      p.tick += STEP;
      const under = get(w, Math.floor(p.x), Math.floor(p.y + 1.6), Math.floor(p.z)) === B.water;
      if (p.tick >= 1) {
        p.tick = 0;
        p.clock = (p.clock || 0) + 1;
        const before = `${p.hp},${p.food},${p.air}`;
        const maxAir = 10 + airBonusOf(p); p.air = under ? Math.max(0, p.air - 1) : maxAir;
        if (under && !p.air) hurt(w, p, 2, 'утонул', true);
        if (p.clock % 25 === 0 && p.food) p.food--;
        if (p.clock % 4 === 0 && p.food >= 16 && p.hp < 20) p.hp++;
        if (p.clock % 4 === 0 && !p.food && p.hp > 1) p.hp--;
        if (before !== `${p.hp},${p.food},${p.air}`) stats(w, p);
      }
    }
    for (const p of w.players.values()) send(p.ws, { t:'tick', time:w.time,
      mobs:[...w.mobs.values()].filter(m => Math.hypot(m.x - p.x, m.z - p.z) < 80).map(m => [m.id, m.kind, +m.x.toFixed(2), +m.y.toFixed(2), +m.z.toFixed(2), +m.yaw.toFixed(2), !!m.tamed]) });
  }
  if (spawnClock >= 3) spawnClock = 0; if (cropClock >= 8) cropClock = 0;
}, STEP * 1000);

function saveAll() { for (const w of worlds.values()) { for (const p of w.players.values()) remember(w, p); save(w); } }
setInterval(saveAll, 15000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { saveAll(); process.exit(); });
if (!listWorlds().length) createWorld('Мой первый мир', 'survival');
server.listen(PORT, '0.0.0.0', () => console.log(`Кубик Party: http://localhost:${PORT}`));
