(function () {
'use strict';
const { LIMIT, H, B, BLOCKS, ITEMS, RECIPES, TRADES, inside, local, ckey } = G;
const $ = id => document.getElementById(id);
const { gl, U } = R;

let ws, S = null, selWorld = null, isHost = false;
const keys = {};
const meshes = new Map(), requested = new Map();   // меши и запрошенные чанки
let worker = null, VIEW = 6, inflight = 0;
try { VIEW = Number(localStorage.getItem('kubikView')) || (matchMedia('(pointer:coarse)').matches ? 3 : 6); } catch {}
const mobile = matchMedia('(pointer:coarse)').matches;
let mobileX = 0, mobileY = 0, mobileSprint = false;

// ---------- сеть и меню ----------
const send = o => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));
function connect() {
  const configured = (window.KUBIK_MOBILE_CONFIG && window.KUBIK_MOBILE_CONFIG.serverUrl || '').trim();
  const endpoint = configured || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  if (!/^wss?:\/\//i.test(endpoint)) { $('conn').textContent = 'Укажи адрес игрового сервера в mobile-config.js'; return; }
  ws = new WebSocket(endpoint);
  ws.onopen = () => $('conn').textContent = 'Выбери мир';
  ws.onclose = () => { $('conn').textContent = 'Нет соединения с сервером, переподключаюсь…'; if (S) leaveWorld(); setTimeout(connect, 2000); };
  ws.onmessage = e => { const m = JSON.parse(e.data); net[m.t]?.(m); };
}
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const net = {
  worlds(m) {
    isHost = m.host;
    document.querySelectorAll('.host').forEach(e => e.classList.toggle('hidden', !m.host));
    if (!m.list.some(w => w.id === selWorld)) selWorld = m.list[0]?.id;
    $('worldList').replaceChildren(...m.list.map(w => el('button', {
      className:'world' + (w.id === selWorld ? ' sel' : ''),
      textContent:`${w.name} — ${w.mode === 'creative' ? 'творческий' : 'выживание'}, ${new Date(w.created).toLocaleDateString('ru')}`,
      onclick:() => { selWorld = w.id; net.worlds(m); },
    })));
  },
  init(m) {
    startWorker(m.seed);
    S = { id:m.id, world:new G.World(), time:m.time, x:m.x, y:m.y, z:m.z, vx:0, vy:0, vz:0, yaw:m.yaw, pitch:0, sel:0, inv:[], hp:20, food:20, air:10, armor:0, mode:'survival',
      mobs:new Map(), players:new Map(), fly:false, ground:false, peak:m.y, streamed:null, mine:null, swing:0, cursor:-1, fx:[] };
    m.players.forEach(addPlayer);
    $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
    lock();
  },
  block(m) {
    if (!S) return;
    S.world.set(m.x, m.y, m.z, m.v);
    worker.postMessage(m);
    if (open('inv')) ui();
  },
  chunks(m) { if (S) worker.postMessage(m); },
  stats(m) {
    if (!S) return;
    Object.assign(S, { hp:m.hp, food:m.food, air:m.air, armor:m.armor, inv:m.inv, mode:m.mode });
    if (S.mode !== 'creative') S.fly = false;
    ui();
  },
  tp(m) { Object.assign(S, { x:m.x, y:m.y, z:m.z, vx:0, vy:0, vz:0, peak:m.y, streamed:null }); $('dead').classList.add('hidden'); lock(); },
  move(m) { if (!S || m.p.id === S.id) return; const q = S.players.get(m.p.id); if (q) Object.assign(q, { tx:m.p.x, ty:m.p.y, tz:m.p.z, yaw:m.p.yaw + Math.PI, name:m.p.name }); else addPlayer(m.p); },
  leave(m) { const q = S?.players.get(m.id); if (q) { R.freeModel(q); S.players.delete(m.id); } },
  tick(m) {
    if (!S) return;
    S.time = m.time;
    const seen = new Set();
    for (const [id, kind, x, y, z, yaw, tamed] of m.mobs) {
      seen.add(id);
      let a = S.mobs.get(id);
      if (!a) S.mobs.set(id, a = { id, kind, x, y, z, yaw, phase:0, amp:0 });
      Object.assign(a, { tx:x, ty:y, tz:z, yaw, tamed:!!tamed });
    }
    for (const [id, a] of S.mobs) if (!seen.has(id)) { R.freeModel(a); S.mobs.delete(id); }
  },
  mobhurt(m) { const a = S?.mobs.get(m.id); if (a) a.flash = .2; sound(180, .08); },
  shot(m) { S?.fx.push({ from:m.from, to:m.to, t:.25 }); sound(600, .05); },
  boom() { sound(60, .5); },
  hurt() { sound(120, .15); $('hurt').style.opacity = .4; setTimeout(() => $('hurt').style.opacity = 0, 150); },
  dead(m) { $('deadWhy').textContent = 'Причина: ' + m.why; closeScreens(); $('dead').classList.remove('hidden'); document.exitPointerLock?.(); },
  notice(m) { notice(m.text); if (!S) $('conn').textContent = m.text; },
  chat(m) {
    const d = el('div', { textContent:`${m.name}: ${m.text}` });
    $('chatlog').append(d); while ($('chatlog').childElementCount > 7) $('chatlog').firstChild.remove();
    setTimeout(() => d.remove(), 12000);
  },
  trade(m) {
    closeScreens(); document.exitPointerLock?.();
    $('tradeName').textContent = m.name + ': обмен';
    const list = o => Object.entries(o).map(([k, n]) => `${ITEMS[k].name} ×${n}`).join(', ');
    $('offers').replaceChildren(...(m.offers || TRADES).map((o, i) => el('button', { textContent:`Отдать: ${list(o.give)} → получить: ${list(o.get)}`, onclick:() => send({ t:'trade', id:m.id, offer:i }) })));
    $('trade').classList.remove('hidden');
  },
};
function addPlayer(p) { S.players.set(p.id, { kind:'player', name:p.name, x:p.x, y:p.y, z:p.z, tx:p.x, ty:p.y, tz:p.z, yaw:p.yaw + Math.PI, phase:0, amp:0 }); }
function join() {
  if (!selWorld) return;
  const name = $('name').value.trim() || 'Игрок';
  try { localStorage.setItem('kubikName', name); } catch {}
  send({ t:'join', world:selWorld, name });
}
try { $('name').value = localStorage.getItem('kubikName') || ''; } catch {}
$('play').onclick = join;
$('dist').value = VIEW;
$('dist').onchange = () => { VIEW = Number($('dist').value); try { localStorage.setItem('kubikView', VIEW); } catch {} };
$('create').onclick = () => { send({ t:'create', name:$('newName').value, mode:$('newMode').value }); $('newName').value = ''; };
$('del').onclick = () => { if (selWorld && confirm('Удалить этот мир без возможности восстановить?')) send({ t:'delete', id:selWorld }); };
function leaveWorld() {
  for (const c of meshes.values()) freeMesh(c);
  meshes.clear(); requested.clear(); inflight = 0; worker?.terminate(); worker = null; S = null; closeScreens(); document.exitPointerLock?.();
  $('hud').classList.add('hidden'); $('water').classList.add('hidden'); $('menu').classList.remove('hidden'); $('chatlog').replaceChildren();
}
$('exit').onclick = () => { ws.onclose = null; ws.close(); leaveWorld(); connect(); };

// ---------- звук ----------
let audio;
function sound(freq, len) {
  try {
    audio = audio || new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'square'; o.frequency.value = freq; o.frequency.exponentialRampToValueAtTime(freq/2, audio.currentTime + len);
    g.gain.value = .04; g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + len);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + len);
  } catch {}
}

// ---------- интерфейс ----------
const open = id => !$(id).classList.contains('hidden');
const busy = () => ['inv','trade','dead','pause','menu'].some(open) || !$('chat').classList.contains('hidden');
function closeScreens() { ['inv','trade','pause','dead'].forEach(i => $(i).classList.add('hidden')); $('chat').classList.add('hidden'); }
const touch = matchMedia('(pointer:coarse)').matches;
const lock = () => { if (!touch) try { R.canvas.requestPointerLock()?.catch?.(() => {}); } catch {} };
function notice(t) { $('notice').textContent = t; $('notice').classList.remove('hidden'); clearTimeout(notice.h); notice.h = setTimeout(() => $('notice').classList.add('hidden'), 2200); }
function slotButton(i, onclick) {
  const s = S.inv[i], b = el('button', { className:'slot' });
  if (s) { b.append(el('img', { src:R.icon(s.id) })); if (s.n > 1) b.append(el('b', { textContent:s.n })); b.title = ITEMS[s.id].name; }
  b.dataset.slot = i; b.onclick = e => onclick(i, e.shiftKey); b.oncontextmenu = e => { e.preventDefault(); onclick(i, false, true); };
  return b;
}
function select(n) { S.sel = (n + 9) % 9; S.mine = null; ui(); }
function invClick(i, shift, half) {
  if (S.cursor < 0) { if (S.inv[i]) S.cursor = i; S.half = !!half; }
  else { if (S.cursor !== i) send({ t:'slot', from:S.cursor, to:i, half:S.half || !!half }); S.cursor = -1; }
  ui();
}
const count = id => S.inv.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0);
function stationNear(kind) {
  for (let dx=-4; dx<=4; dx++) for (let dy=-2; dy<=3; dy++) for (let dz=-4; dz<=4; dz++) {
    if (S.world.get(Math.floor(S.x)+dx, Math.floor(S.y)+dy, Math.floor(S.z)+dz) === B[kind]) return true;
  }
  return false;
}
let creativeCategory = 'all', creativeQuery = '';
function renderCreativeCatalog() {
  const cat = $('catalog'); if (!cat || !S || S.mode !== 'creative') return;
  const entries = Object.keys(ITEMS).filter(id => {
    const it = ITEMS[id], block = !!it.block;
    const match = creativeCategory === 'all' || (creativeCategory === 'blocks' && block) || (creativeCategory === 'tools' && !!it.tool) || (creativeCategory === 'food' && it.food) || (creativeCategory === 'other' && !block && !it.tool && !it.food);
    return match && (!creativeQuery || (it.name + ' ' + id).toLowerCase().includes(creativeQuery));
  });
  cat.replaceChildren(...entries.map(id => {
    const b = el('button', { className:'slot', title:ITEMS[id].name, onclick:() => send({ t:'creative', item:id, slot:S.sel }) });
    b.append(el('img', { src:R.icon(id) })); return b;
  }));
}
function ui() {
  if (!S) return;
  $('hotbar').replaceChildren(...Array.from({ length:9 }, (_, i) => { const b = slotButton(i, select); b.classList.toggle('sel', i === S.sel); return b; }));
  const held = S.inv[S.sel]; $('held').textContent = held ? ITEMS[held.id].name : '';
  const surv = S.mode !== 'creative';
  $('hp').textContent = surv ? `❤ ${S.hp}/20` + (S.armor ? `  🛡 ${S.armor}` : '') : 'Творческий режим';
  $('food').textContent = surv ? `🍗 ${S.food}/20` : '';
  const maxAir = 10 + S.inv.reduce((n, slot) => n + ((slot && ITEMS[slot.id] && ITEMS[slot.id].airBonus) || 0), 0);
  $('air').textContent = surv && S.air < maxAir ? `🫧 ${Math.ceil(S.air)}/${maxAir}` : '';
  if (!open('inv')) return;
  const make = i => { const b = slotButton(i, invClick); b.classList.toggle('sel', i === S.cursor); return b; };
  $('bag').replaceChildren(...Array.from({ length:32 }, (_, i) => make(i + 9)));
  $('invHot').replaceChildren(...Array.from({ length:9 }, (_, i) => make(i)));
  $('catWrap').classList.toggle('hidden', surv);
  if (!surv) renderCreativeCatalog();
  const table = stationNear('table'), furnace = stationNear('furnace');
  $('station').textContent = `Верстак рядом: ${table ? 'да' : 'нет'} · печь рядом: ${furnace ? 'да' : 'нет'}`;
  const can = r => !surv || ((!r.station || (r.station === 'table' ? table : furnace)) && Object.entries(r.cost).every(([k, n]) => count(k) >= n));
  const scroll = $('recipes').scrollTop;
  $('recipes').replaceChildren(...[...RECIPES].sort((a, b) => can(b) - can(a) || a.id - b.id).map(r => {
    const b = el('button', { className:'recipe' + (can(r) ? '' : ' no'), onclick:() => send({ t:'craft', id:r.id }) });
    const cost = Object.entries(r.cost).map(([k, n]) => `${ITEMS[k].name} ${count(k)}/${n}`).join(', ');
    b.append(el('img', { src:R.icon(r.out) }), el('span', { textContent:`${ITEMS[r.out].name}${r.n > 1 ? ' ×' + r.n : ''} — ${cost}${r.station ? (r.station === 'table' ? ' (верстак)' : ' (печь)') : ''}` }));
    return b;
  }));
  $('recipes').scrollTop = scroll;
}
function toggleInv() {
  if (open('inv')) { $('inv').classList.add('hidden'); S.cursor = -1; lock(); }
  else if (!busy()) { $('inv').classList.remove('hidden'); document.exitPointerLock?.(); ui(); }
}
$('creativeSearch').addEventListener('input', e => { creativeQuery = e.target.value.toLowerCase().trim(); renderCreativeCatalog(); });
document.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { creativeCategory = b.dataset.cat; document.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('sel', x === b)); renderCreativeCatalog(); });
$('closeInv').onclick = toggleInv;
$('closeTrade').onclick = () => { $('trade').classList.add('hidden'); lock(); };
$('respawn').onclick = () => send({ t:'respawn' });
$('resume').onclick = () => { $('pause').classList.add('hidden'); lock(); };

// ---------- прицел и действия ----------
const forward = () => [-Math.sin(S.yaw) * Math.cos(S.pitch), Math.sin(S.pitch), -Math.cos(S.yaw) * Math.cos(S.pitch)];
const eyeY = () => S.y + (keys.ShiftLeft ? 1.45 : 1.62);
function raycast(max = 5.5) {
  const o = [S.x, eyeY(), S.z], d = forward(), p = o.map(Math.floor);
  const step = d.map(v => v > 0 ? 1 : -1), delta = d.map(v => Math.abs(1 / (v || 1e-9)));
  const side = d.map((v, i) => (v > 0 ? p[i] + 1 - o[i] : o[i] - p[i]) * delta[i]);
  let normal = [0,0,0], t = 0;
  while (t <= max) {
    if (inside(...p)) { const id = S.world.get(...p); if (id && !BLOCKS[id].liquid) return { x:p[0], y:p[1], z:p[2], id, n:normal, t }; }
    const a = side[0] < side[1] ? (side[0] < side[2] ? 0 : 2) : (side[1] < side[2] ? 1 : 2);
    t = side[a]; side[a] += delta[a]; p[a] += step[a]; normal = [0,0,0]; normal[a] = -step[a];
  }
  return null;
}
function mobTarget(limit) {
  const o = [S.x, eyeY(), S.z], d = forward(); let best = null, bt = Math.min(4, limit);
  for (const m of S.mobs.values()) {
    const lo = [m.x-.45, m.y, m.z-.45], hi = [m.x+.45, m.y+1.9, m.z+.45];
    let a = 0, b = bt;
    for (let i = 0; i < 3; i++) { const t1 = (lo[i]-o[i])/(d[i]||1e-9), t2 = (hi[i]-o[i])/(d[i]||1e-9); a = Math.max(a, Math.min(t1,t2)); b = Math.min(b, Math.max(t1,t2)); }
    if (a <= b) { best = m; bt = a; }
  }
  return best;
}
function mineTime(id) {
  const b = BLOCKS[id];
  if (S.mode === 'creative') return .15;
  if (b.hard === Infinity) return Infinity;
  const s = S.inv[S.sel], tool = s && ITEMS[s.id];
  const right = tool && tool.tool === b.tool;
  let t = b.hard * 1.2;
  if (right) t /= 1 + tool.tier * 1.6;
  if (b.tier && !(right && tool.tier >= b.tier)) t *= 2.5;
  return Math.max(.08, t);
}
function primary() {
  if (!S || busy()) return;
  S.swing = 1;
  const hit = raycast(), mob = mobTarget(hit ? hit.t : 99);
  if (mob) { send({ t:'hit', id:mob.id, slot:S.sel }); S.holding = false; }
}
function use() {
  if (!S || busy()) return;
  const hit = raycast(), mob = mobTarget(hit ? hit.t : 99);
  const s = S.inv[S.sel], item = s && ITEMS[s.id];
  if (mob && mob.kind === 'villager') return send({ t:'hit', id:mob.id });
  if (mob && mob.kind==='horse') return send({ t:mob.tamed?'ride':'tame', id:mob.id, slot:S.sel });
  if (mob && ['wolf','cat'].includes(mob.kind)) return send({ t:'tame', id:mob.id, slot:S.sel });
  if (mob && ['sheep','hen','cow','pig'].includes(mob.kind) && ['wheat','carrot','seed_wheat'].includes(s?.id)) return send({ t:'feed', id:mob.id, slot:S.sel });
  if (item?.tool === 'fishing_rod') { if (hit && hit.id === B.water) send({ t:'fish', slot:S.sel, x:hit.x, y:hit.y, z:hit.z }); else if (!hit) send({ t:'fish', slot:S.sel, x:Math.round(S.x + Math.sin(S.yaw)*4), y:Math.round(S.y), z:Math.round(S.z - Math.cos(S.yaw)*4) }); return; }
  if (hit && !keys.ShiftLeft) {
    if (BLOCKS[hit.id].door) return send({ t:'door', x:hit.x, y:hit.y, z:hit.z });
    if (hit.id === B.table || hit.id === B.furnace) return toggleInv();
  }
  if (item?.food && !['carrot','potato'].includes(s?.id)) return send({ t:'eat', slot:S.sel });
  if (!hit) return;
  if (s?.id === 'boat' && hit.id === B.water) return send({ t:'place', slot:S.sel, x:hit.x, y:hit.y, z:hit.z });
  if (item?.tool === 'hoe') return send({ t:'till', slot:S.sel, x:hit.x, y:hit.y, z:hit.z });
  if (['seed_wheat','carrot','potato'].includes(s?.id)) return send({ t:'plant', slot:S.sel, x:hit.x, y:hit.y, z:hit.z });
  if (!item?.block) return;
  const into = BLOCKS[hit.id].key === 'tallgrass';
  send({ t:'place', slot:S.sel, x:hit.x + (into ? 0 : hit.n[0]), y:hit.y + (into ? 0 : hit.n[1]), z:hit.z + (into ? 0 : hit.n[2]) });
  S.swing = 1; sound(220, .06);
}
function mining(dt) {
  const hit = S.holding && !busy() ? raycast() : null;
  if (!hit || mobTarget(hit.t)) { S.mine = null; return; }
  const key = `${hit.x},${hit.y},${hit.z},${S.sel}`;
  if (!S.mine || S.mine.key !== key) S.mine = { key, p:0, hit };
  S.mine.p += dt / mineTime(hit.id);
  if (S.swing < .1) { S.swing = 1; sound(100 + Math.random()*40, .04); }
  if (S.mine.p >= 1) { send({ t:'break', x:hit.x, y:hit.y, z:hit.z, slot:S.sel }); S.mine = { key, p:-.25, hit }; }
}

// ---------- ввод ----------
let lastSpace = 0;
function press(code) {
  if (!S) return;
  if (code === 'Space' && S.mode === 'creative' && !keys.Space) { const n = performance.now(); if (n - lastSpace < 300) { S.fly = !S.fly; S.vy = 0; lastSpace = 0; } else lastSpace = n; }
  keys[code] = true;
}
addEventListener('keydown', e => {
  if (!S) return;
  const chat = $('chat');
  if (!chat.classList.contains('hidden')) {
    if (e.code === 'Enter' || e.code === 'Escape') { if (e.code === 'Enter') send({ t:'chat', text:chat.value }); chat.value = ''; chat.classList.add('hidden'); lock(); }
    return;
  }
  if (e.ctrlKey || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyE' || e.code === 'KeyI') return toggleInv();
  if (e.code === 'Escape') { if (open('inv')) toggleInv(); else if (open('trade')) $('closeTrade').click(); else if (!open('dead')) $('pause').classList.toggle('hidden'); return; }
  if (busy()) return;
  if (e.code === 'KeyT') { e.preventDefault(); for (const k in keys) keys[k] = false; chat.classList.remove('hidden'); document.exitPointerLock?.(); return chat.focus(); }
  if (e.code === 'KeyV') send({ t:'mode' });
  if (/^Digit[1-9]$/.test(e.code)) select(Number(e.code[5]) - 1);
  press(e.code);
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (S) S.holding = false; resetStick?.(); drag = null; });
addEventListener('wheel', e => { if (S && !busy()) select(S.sel + Math.sign(e.deltaY)); }, { passive:true });
R.canvas.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
R.canvas.addEventListener('mousedown', e => {
  if (!S || touch) return;
  if (e.button === 1) {
    // Средняя кнопка мыши: выбрать блок под прицелом в творческом режиме.
    e.preventDefault();
    if (S.mode === 'creative' && !busy()) {
      const hit = raycast();
      const item = hit && G.BLOCKS[hit.id]?.key;
      if (item && Object.hasOwn(ITEMS, item)) send({ t:'creative', item, slot:S.sel });
    }
    return;
  }
  if (document.pointerLockElement !== R.canvas && !busy()) lock();
  if (e.button === 0) { S.holding = true; primary(); }
  if (e.button === 2) { keys.use = true; S.useWait = .25; use(); }
});
addEventListener('mouseup', e => { if (e.button === 0 && S) S.holding = false; if (e.button === 2) keys.use = false; });
addEventListener('contextmenu', e => e.preventDefault());
const look = (dx, dy, k) => { S.yaw -= dx * k; S.pitch = Math.max(-1.55, Math.min(1.55, S.pitch - dy * k)); };
addEventListener('mousemove', e => { if (S && document.pointerLockElement === R.canvas) look(e.movementX, e.movementY, .0023); });
let wasLocked = false;
document.addEventListener('pointerlockchange', () => {
  const on = document.pointerLockElement === R.canvas;
  if (!on && wasLocked && S && !busy()) $('pause').classList.remove('hidden');   // Esc
  if (!on && S) { S.holding = false; for (const k in keys) keys[k] = false; }
  wasLocked = on;
});
// Сенсорное управление: аналоговый джойстик слева, обзор свайпом справа.
let drag = null;
R.canvas.addEventListener('pointerdown', e => {
  if (mobile && e.clientX > innerWidth * .38 && e.pointerType !== 'mouse') {
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY };
    try { R.canvas.setPointerCapture(e.pointerId); } catch {}
  }
});
R.canvas.addEventListener('pointermove', e => {
  if (S && drag && e.pointerId === drag.id) {
    look(e.clientX - drag.x, e.clientY - drag.y, .0045);
    drag.x = e.clientX; drag.y = e.clientY;
  }
});
addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) drag = null; });
const hold = (b, down, up) => { b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); down(); }); for (const n of ['pointerup','pointercancel','lostpointercapture']) b.addEventListener(n, up); };
const base = $('stickBase'), knob = $('stickKnob');
let stickPointer = null;
function moveStick(e) {
  const r = base.getBoundingClientRect(), cx = r.left + r.width/2, cy = r.top + r.height/2;
  const dx = e.clientX-cx, dy = e.clientY-cy, max = r.width*.34, len = Math.hypot(dx,dy), k = len > max ? max/len : 1;
  mobileX = Math.max(-1,Math.min(1,dx*k/max)); mobileY = Math.max(-1,Math.min(1,dy*k/max));
  knob.style.left = `calc(50% + ${dx*k}px)`; knob.style.top = `calc(50% + ${dy*k}px)`;
}
base.addEventListener('pointerdown', e => { e.preventDefault(); stickPointer=e.pointerId; base.setPointerCapture(e.pointerId); moveStick(e); });
base.addEventListener('pointermove', e => { if (stickPointer===e.pointerId) moveStick(e); });
function resetStick(){ stickPointer=null; mobileX=mobileY=0; knob.style.left='50%'; knob.style.top='50%'; }
base.addEventListener('pointerup', resetStick); base.addEventListener('pointercancel', resetStick); base.addEventListener('lostpointercapture', resetStick);
hold($('tJump'), () => press('Space'), () => keys.Space=false);
hold($('tSprint'), () => { mobileSprint=!mobileSprint; $('tSprint').classList.toggle('sel',mobileSprint); }, () => {});
hold($('tBreak'), () => { if (S) { S.holding = true; primary(); } }, () => { if (S) S.holding = false; });
$('tUse').onclick = use; $('tInv').onclick = () => { if (S) toggleInv(); };

// ---------- физика ----------
function physics(dt) {
  if (open('dead') || !S.world.has(Math.floor(S.x) >> 4, Math.floor(S.z) >> 4)) return;   // ждём загрузки местности
  const free = !busy();
  const f = free ? (mobile ? -mobileY : 0) + (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) : 0, s = free ? (mobile ? mobileX : 0) + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) : 0;
  const cell = y => { const x = Math.floor(S.x), yy = Math.floor(y), z = Math.floor(S.z); return inside(x,yy,z) ? S.world.get(x,yy,z) : 0; };
  const wet = cell(S.y + .4) === B.water;
  const sneak = keys.ShiftLeft, run = (keys.ControlLeft || mobileSprint) && f > 0 && S.food > 6;
  const speed = S.fly ? 11 : wet ? 2.6 : sneak ? 1.6 : run ? 6.4 : 4.4;
  const len = Math.hypot(f, s) || 1;
  const wx = (-Math.sin(S.yaw) * f + Math.cos(S.yaw) * s) / len * speed, wz = (-Math.cos(S.yaw) * f - Math.sin(S.yaw) * s) / len * speed;
  const k = Math.min(1, dt * (S.ground || S.fly ? 14 : 5));
  S.vx += (wx - S.vx) * k; S.vz += (wz - S.vz) * k;
  if (S.fly) S.vy = free ? ((keys.Space ? 1 : 0) - (sneak ? 1 : 0)) * 9 : 0;
  else if (wet) S.vy = Math.max(-3, S.vy - 8*dt) + (free && keys.Space ? 22*dt : 0), S.vy = Math.min(S.vy, 4);
  else { S.vy = Math.max(-40, S.vy - 27*dt); if (free && keys.Space && S.ground) S.vy = 8.4; }

  const r = .3, h = 1.8;
  for (const a of ['x','z']) {
    const old = S[a], hit = G.moveAxis(S.world, S, a, S['v' + a] * dt, r, h);
    if (sneak && S.ground && !S.fly && !G.collides(S.world, S.x, S.y - .1, S.z, r, h)) { S[a] = old; S['v' + a] = 0; }
    else if (hit) { S['v' + a] = 0; if (wet && keys.Space) S.vy = 6; }
  }
  const down = S.vy < 0;
  const hit = G.moveAxis(S.world, S, 'y', S.vy * dt, r, h);
  S.ground = hit && down;
  if (hit) S.vy = 0;
  if (S.ground || wet || S.fly) { if (S.ground && !wet && !S.fly && S.peak - S.y > 3.5) send({ t:'fall', h:S.peak - S.y }); S.peak = S.y; }
  else S.peak = Math.max(S.peak, S.y);
  const edge = LIMIT - .31;
  S.x = Math.max(-edge, Math.min(edge, S.x)); S.z = Math.max(-edge, Math.min(edge, S.z));
  if (S.y < -5) Object.assign(S, { y:H, vy:0, peak:H });
}

// ---------- кадр ----------
const freeMesh = c => { gl.deleteBuffer(c.solid.buf); gl.deleteBuffer(c.water.buf); };
function startWorker(seed) {
  worker?.terminate();
  worker = new Worker('worker.js');
  worker.postMessage({ t:'init', seed, tiles:R.tiles, view:VIEW });
  worker.onmessage = ({ data:m }) => {
    if (!S) return;
    const k = ckey(m.cx, m.cz);
    if (!requested.has(k)) return;               // чанк уже выгружен
    if (m.t === 'data') { S.world.add(m.cx, m.cz, m.data); requested.get(k).loaded = true; inflight--; }
    else {
      const old = meshes.get(k);
      meshes.set(k, { cx:m.cx, cz:m.cz, light:m.light, solid:R.upload(m.solid, old?.solid), water:R.upload(m.water, old?.water) });
    }
  };
}
// Запрашиваем чанки вокруг игрока (на один дальше видимости — для света) и выгружаем дальние.
function stream() {
  const pcx = Math.floor(S.x) >> 4, pcz = Math.floor(S.z) >> 4, key = pcx + ',' + pcz;
  if (S.streamed !== key) {
    S.streamed = key;
    worker.postMessage({ t:'pos', cx:pcx, cz:pcz });
    const gone = [];
    for (const [k, c] of requested) if (Math.max(Math.abs(c.cx-pcx), Math.abs(c.cz-pcz)) > VIEW + 2) {
      if (!c.loaded) inflight--;
      gone.push([c.cx, c.cz]); requested.delete(k); S.world.drop(c.cx, c.cz);
      const m = meshes.get(k); if (m) { freeMesh(m); meshes.delete(k); }
    }
    if (gone.length) worker.postMessage({ t:'drop', list:gone });
    S.want = [];
    for (let dx=-VIEW-1; dx<=VIEW+1; dx++) for (let dz=-VIEW-1; dz<=VIEW+1; dz++) S.want.push([pcx+dx, pcz+dz, dx*dx+dz*dz]);
    S.want.sort((a, b) => a[2] - b[2]);
  }
  if (inflight >= (mobile ? 20 : 48) || !S.want.length) return;
  const list = [];
  while (S.want.length && list.length < (mobile ? 10 : 24)) {
    const [cx, cz] = S.want.shift(), k = ckey(cx, cz);
    if (!requested.has(k)) { requested.set(k, { cx, cz, loaded:false }); list.push([cx, cz]); inflight++; }
  }
  if (list.length) send({ t:'chunks', list });
}
function lightAt(x, y, z) {
  const c = meshes.get(ckey(x >> 4, z >> 4));
  if (!c || y >= H) return [1, 0];
  const v = c.light[local(x, Math.max(0, y), z)];
  return [(v >> 4)/15, (v & 15)/15];
}
let handMesh = null, outline = null, crack = null, fxMesh = null, orbs = null;
function skyState() {
  const phase = (S.time % 600) / 600;               // 0–0.6 день, затем ночь
  const day = phase < .52 ? 1 : phase < .62 ? 1 - (phase-.52)/.1*.82 : phase < .92 ? .18 : .18 + (phase-.92)/.08*.82;
  const k = (day - .18) / .82, mix = (a, b) => a.map((v, i) => b[i] + (v - b[i]) * k);
  return { day, phase, color:mix([.56,.76,.95], [.03,.04,.1]) };
}
function render(t) {
  const c = R.canvas, dpr = Math.min(devicePixelRatio || 1, mobile ? 1.2 : 1.75), w = Math.floor(innerWidth*dpr), h = Math.floor(innerHeight*dpr);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  gl.viewport(0, 0, w, h);
  const cam = [S.x, eyeY(), S.z], rel = (x, y, z) => R.move(x - cam[0], y - cam[1], z - cam[2]);
  const sk = skyState(), under = S.world.get(Math.floor(S.x), Math.floor(eyeY()), Math.floor(S.z)) === B.water;
  $('water').classList.toggle('hidden', !under);
  const fog = under ? [.08,.2,.4] : sk.color, far = under ? 22 : VIEW*16;
  gl.clearColor(...fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
  const proj = R.perspective((keys.ControlLeft && keys.KeyW ? 82 : 75) * Math.PI/180, w/h, .07, 400);
  const rot = R.mul(R.rotX(-S.pitch), R.rotY(-S.yaw));
  const vp = R.mul(proj, rot);   // всё рисуется относительно камеры: без дрожания на краю мира
  gl.uniform1f(U.alpha, 1); gl.uniform1f(U.flash, 0);

  // солнце, луна и облака
  if (!orbs) {
    const s = [], m = [], cl = [];
    GEO.box(s, -7,-7,-1, 7,7,1, [1,.95,.6]); GEO.box(m, -5,-5,-1, 5,5,1, [.82,.86,1]);
    for (let i = 0; i < 40; i++) { const x = (i*97)%320 - 160, z = (i*53 + i*i*7)%320 - 160; GEO.box(cl, x, 0, z, x + 10 + i%4*5, 3, z + 7 + i%3*5, [1,1,1]); }
    orbs = { s:R.upload(s), m:R.upload(m), cl:R.upload(cl) };
  }
  if (!under) {
    gl.depthMask(false);
    gl.uniform1f(U.far, 1000); gl.uniform1f(U.day, 1);
    const a = sk.phase < .57 ? sk.phase/.57*Math.PI : Math.PI + (sk.phase-.57)/.43*Math.PI;
    const centre = R.mul(proj, rot);
    for (const [mesh, ang] of [[orbs.s, a], [orbs.m, a + Math.PI]]) {
      gl.uniformMatrix4fv(U.vp, false, centre);
      const d = 150;
      R.draw(mesh, R.move(Math.cos(ang)*d, Math.sin(ang)*d, -30));
    }
    gl.depthMask(true);
  }
  gl.uniformMatrix4fv(U.vp, false, vp);
  gl.uniform1f(U.day, sk.day); gl.uniform3fv(U.fog, fog); gl.uniform1f(U.far, far);
  // только чанки в пределах видимости и в поле зрения камеры
  const fw = forward(), flat = Math.hypot(fw[0], fw[2]), wide = Math.atan(Math.tan(41*Math.PI/180) * Math.max(1, w/h)) + .15;
  const visible = [...meshes.values()].filter(c => {
    const dx = c.cx*16+8 - S.x, dz = c.cz*16+8 - S.z, d = Math.hypot(dx, dz);
    if (d > far + 16) return false;
    if (d < 32 || flat < .5) return true;
    return Math.acos((dx*fw[0] + dz*fw[2]) / d / flat) < wide + Math.asin(Math.min(1, 12/d));
  });
  S.drawn = visible.length;
  visible.sort((a, b) => Math.hypot(a.cx*16+8-S.x, a.cz*16+8-S.z) - Math.hypot(b.cx*16+8-S.x, b.cz*16+8-S.z));
  for (const c of visible) R.draw(c.solid, rel(c.cx*16, 0, c.cz*16));
  if (!under) {
    const drift = (((t*1.2 - S.x) % 320) + 320) % 320 - 160, dz = ((-S.z % 320) + 320) % 320 - 160;
    gl.uniform1f(U.far, 190); R.draw(orbs.cl, R.move(drift, H + 12 - cam[1], dz)); gl.uniform1f(U.far, far);
  }

  for (const m of [...S.mobs.values(), ...S.players.values()]) {
    gl.uniform1f(U.flash, m.flash > 0 ? .5 : 0);
    R.drawModel(m, t, ...lightAt(Math.floor(m.x), Math.floor(m.y + .9), Math.floor(m.z)), cam);
  }
  gl.uniform1f(U.flash, 0);

  // рамка и трещины
  const hit = busy() ? null : raycast();
  if (hit) {
    const e = .04, lo = [-e, -e, -e], hi = [1+e, 1+e, 1+e], v = [], at = rel(hit.x, hit.y, hit.z);
    for (let a = 0; a < 3; a++) for (const u of [0,1]) for (const q of [0,1]) for (const end of [0,1]) {
      const p = [0,0,0]; p[a] = end; p[(a+1)%3] = u; p[(a+2)%3] = q;
      v.push(...p.map((s, i) => s ? hi[i] : lo[i]), 1/512, 1/512, 1,0,1, 0,0,0);
    }
    outline = R.upload(v, outline); R.draw(outline, at, gl.LINES);
    if (S.mine && S.mine.p > 0) {
      const v2 = [], d = .032;
      GEO.box(v2, -d, -d, -d, 1+d, 1+d, 1+d, [1,1,1], R.tiles['crack' + Math.min(3, Math.floor(S.mine.p*4))]);
      crack = R.upload(v2, crack);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); R.draw(crack, at); gl.disable(gl.BLEND);
    }
  }
  // стрелы
  if (S.fx.length) {
    const v = [];
    for (const f of S.fx) v.push(...f.from.map((a, i) => a - cam[i]), 1/512,1/512, 1,1,1, 1,1,.6, ...f.to.map((a, i) => a - cam[i]), 1/512,1/512, 1,1,1, 1,1,.6);
    fxMesh = R.upload(v, fxMesh); R.draw(fxMesh, null, gl.LINES);
  }
  // вода
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
  for (const c of visible.reverse()) R.draw(c.water, rel(c.cx*16, 0, c.cz*16));
  gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
  drawHands(t, proj, sk);
}
function drawHands(t, proj, sk) {
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.vp, false, proj); gl.uniform1f(U.far, 1000);
  const x = Math.floor(S.x), y = Math.max(0, Math.min(H-1, Math.floor(eyeY()))), z = Math.floor(S.z);
  const l = lightAt(x, y, z);
  const speed = Math.min(1, Math.hypot(S.vx, S.vz)/4), bobX = Math.sin(t*9)*.02*speed, bobY = Math.abs(Math.cos(t*9))*.025*speed;
  const swing = Math.sin(S.swing * Math.PI), aspect = innerWidth/innerHeight, side = Math.min(.62, .4*aspect);
  const skin = [.91,.7,.54], sleeve = [.85,.47,.18];
  const item = S.inv[S.sel] && ITEMS[S.inv[S.sel].id];
  for (const s of [1, -1]) {
    const v = [];
    GEO.box(v, -.055,-.06,-.2, .055,.06,.02, skin, 0, l);
    GEO.box(v, -.065,-.07,.02, .065,.07,.55, sleeve, 0, l);
    if (s === 1 && item?.block) {
      const b = BLOCKS[item.block];
      if (b.cross || b.door) GEO.box(v, -.005,0,-.34, .005,.22,-.14, [1,1,1], R.faceTex(b,0), l);
      else GEO.box(v, -.11,0,-.36, .09,.2,-.16, [1,1,1], [0,1,2,3,4,5].map(f => R.faceTex(b,f)), l);
    } else if (s === 1 && item?.tool) {
      const col = { wood:[.75,.6,.37], stone:[.6,.63,.64], iron:[.9,.91,.92], crystal:[.31,.88,.9] }[item.tint];
      GEO.box(v, -.018,.02,-.22, .018,.42,-.18, [.48,.33,.19], 0, l);
      if (item.tool === 'sword') GEO.box(v, -.02,.12,-.23, .02,.52,-.17, col, 0, l);
      else if (item.tool === 'pickaxe') GEO.box(v, -.025,.38,-.36, .025,.44,-.06, col, 0, l);
      else GEO.box(v, -.025,.32,-.3, .025,.46,-.18, col, 0, l);
    } else if (s === 1 && item) GEO.box(v, -.05,.04,-.24, .05,.14,-.16, [.8,.6,.3], 0, l);
    handMesh = R.upload(v, handMesh);
    const sw = s === 1 ? swing : 0;
    const m = R.mul(R.move(s*side + bobX - sw*.18, -.47 - bobY + sw*.08, -.72 - sw*.12), R.mul(R.rotY(s*.3), R.rotX(.28 - sw*1.1)));
    R.draw(handMesh, m);
  }
}
let last = performance.now(), netClock = 0, frames = 0, fpsClock = 0, fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last)/1000); last = now;
  if (!S) return;
  stream();
  physics(dt);
  mining(dt);
  if (keys.use && (S.useWait -= dt) <= 0) { S.useWait = .22; const s = S.inv[S.sel]; if (s && ITEMS[s.id].block) use(); }
  S.swing = Math.max(0, S.swing - dt*4);
  for (const m of [...S.mobs.values(), ...S.players.values()]) {
    const dx = m.tx - m.x, dy = m.ty - m.y, dz = m.tz - m.z, k = Math.min(1, dt*12);
    m.amp += (Math.min(1, Math.hypot(dx, dz)*5) - m.amp) * Math.min(1, dt*8); m.phase += dt*9*m.amp;
    m.x += dx*k; m.y += dy*k; m.z += dz*k; m.flash = (m.flash || 0) - dt;
  }
  S.fx = S.fx.filter(f => (f.t -= dt) > 0);
  if ((netClock += dt) > .1) { netClock = 0; send({ t:'move', x:S.x, y:S.y, z:S.z, yaw:S.yaw }); }
  render(now/1000);
  $('mine').classList.toggle('hidden', !(S.mine && S.mine.p > 0));
  if (S.mine) $('mine').firstElementChild.style.width = Math.min(100, Math.max(0, S.mine.p*100)) + '%';
  frames++; fpsClock += dt;
  if (fpsClock > .5) { fps = Math.round(frames/fpsClock); frames = 0; fpsClock = 0;
    const tm = skyState().phase;
    $('info').textContent = `${tm < .57 ? '☀ День' : tm < .92 ? '🌙 Ночь, берегись!' : '🌅 Рассвет'} · x ${S.x.toFixed(0)} y ${S.y.toFixed(0)} z ${S.z.toFixed(0)} · игроков ${S.players.size + 1} · FPS ${fps}` + (S.fly ? ' · полёт' : '') + ` · чанков ${S.drawn || 0}/${meshes.size}`;
  }
}
window.kubik = { get state() { return S; }, send, meshes };   // для отладки из консоли
connect();
requestAnimationFrame(frame);
})();

window.addEventListener('keydown', e => { if (e.code==='ShiftLeft' && S) send({t:'dismount'}); });
