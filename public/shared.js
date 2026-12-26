// Общие правила игры: используются и сервером, и клиентом.
(function (root) {
'use strict';
const SIZE = 30000000, LIMIT = SIZE / 2, H = 64, SEA = 24, CS = 16, VIL = 384;

// name, название, текстуры [верх, бок, низ], свойства
const BLOCKS = [
  { key:'air', name:'Воздух', solid:false, opaque:false },
  { key:'boat', name:'Лодка', tex:'planks', solid:false, opaque:false, cross:true, hard:.3, drop:'boat' },
  { key:'grass', name:'Дёрн', tex:['grassTop','grassSide','dirt'], hard:.6, tool:'shovel', drop:'dirt' },
  { key:'dirt', name:'Земля', tex:'dirt', hard:.5, tool:'shovel' },
  { key:'stone', name:'Камень', tex:'stone', hard:1.6, tool:'pickaxe', tier:1, drop:'cobble' },
  { key:'cobble', name:'Булыжник', tex:'cobble', hard:1.8, tool:'pickaxe', tier:1 },
  { key:'sand', name:'Песок', tex:'sand', hard:.5, tool:'shovel' },
  { key:'snow', name:'Заснеженный дёрн', tex:['snow','snowSide','dirt'], hard:.6, tool:'shovel' },
  { key:'log', name:'Бревно', tex:['logTop','log','logTop'], hard:1.2, tool:'axe' },
  { key:'leaves', name:'Листва', tex:'leaves', hard:.25, opaque:false },
  { key:'planks', name:'Доски', tex:'planks', hard:1.1, tool:'axe' },
  { key:'glass', name:'Стекло', tex:'glass', hard:.3, opaque:false },
  { key:'brick', name:'Кирпичи', tex:'brick', hard:1.8, tool:'pickaxe', tier:1 },
  { key:'coal_ore', name:'Угольная руда', tex:'coalOre', hard:2, tool:'pickaxe', tier:1, drop:'coal' },
  { key:'iron_ore', name:'Железная руда', tex:'ironOre', hard:2.4, tool:'pickaxe', tier:2, drop:'raw_iron' },
  { key:'gold_ore', name:'Золотая руда', tex:'goldOre', hard:2.6, tool:'pickaxe', tier:3, drop:'raw_gold' },
  { key:'crystal_ore', name:'Кристальная руда', tex:'crystalOre', hard:3, tool:'pickaxe', tier:3, drop:'crystal' },
  { key:'bedrock', name:'Коренная порода', tex:'bedrock', hard:Infinity },
  { key:'water', name:'Вода', tex:'water', solid:false, opaque:false, liquid:true },
  { key:'prismarine', name:'Призмарин', tex:'prismarine', hard:1.5, tool:'pickaxe' },
  { key:'sea_lantern', name:'Морской фонарь', tex:'seaLantern', hard:.3, light:15 },
  { key:'coral', name:'Коралловый блок', tex:'coral', hard:1, tool:'pickaxe' },
  { key:'coral_plant', name:'Коралловый куст', tex:'coralPlant', solid:false, opaque:false, cross:true, hard:.1 },
  { key:'kelp', name:'Ламинария', tex:'kelp', solid:false, opaque:false, cross:true, hard:.1 },
  { key:'treasure_chest', name:'Сундук с сокровищами', tex:'furnace', hard:2, tool:'axe', drop:'treasure_chest' },
  { key:'torch', name:'Факел', tex:'torch', solid:false, opaque:false, cross:true, light:14, hard:.05 },
  { key:'table', name:'Верстак', tex:['tableTop','tableSide','planks'], hard:1.2, tool:'axe' },
  { key:'furnace', name:'Печь', tex:['cobble','furnace','cobble'], hard:2, tool:'pickaxe', tier:1 },
  { key:'door', name:'Дверь', tex:'door', opaque:false, door:true, hard:.9, tool:'axe' },
  { key:'door_open', name:'Открытая дверь', tex:'door', solid:false, opaque:false, door:true, hard:.9, tool:'axe', drop:'door' },
  { key:'cactus', name:'Кактус', tex:'cactus', hard:.4 },
  { key:'flower', name:'Цветок', tex:'flower', solid:false, opaque:false, cross:true, hard:.05 },
  { key:'tallgrass', name:'Трава', tex:'tallgrass', solid:false, opaque:false, cross:true, hard:.05, drop:null },
  { key:'lamp', name:'Светильник', tex:'lamp', hard:.6, light:15 },
  { key:'wool', name:'Шерсть', tex:'wool', hard:.5 },
  // Дополнительные строительные блоки первого этапа
  { key:'sandstone', name:'Песчаник', tex:'sandstone', hard:.8, tool:'pickaxe' },
  { key:'gravel', name:'Гравий', tex:'gravel', hard:.6, tool:'shovel' },
  { key:'mossy_cobble', name:'Замшелый булыжник', tex:'mossyCobble', hard:2, tool:'pickaxe', tier:1 },
  { key:'obsidian', name:'Обсидиан', tex:'obsidian', hard:18, tool:'pickaxe', tier:4 },
  { key:'bookshelf', name:'Книжная полка', tex:'bookshelf', hard:1.5, tool:'axe' },
  { key:'hay', name:'Сноп сена', tex:'hay', hard:.5, tool:'axe' },
  { key:'pumpkin', name:'Тыква', tex:'pumpkin', hard:1, tool:'axe' },
  { key:'redstone_ore', name:'Редстоуновая руда', tex:'redstoneOre', hard:3, tool:'pickaxe', tier:2, drop:'redstone' },
  { key:'lapis_ore', name:'Лазуритовая руда', tex:'lapisOre', hard:3, tool:'pickaxe', tier:2, drop:'lapis' },
  { key:'diamond_ore', name:'Алмазная руда', tex:'diamondOre', hard:3.2, tool:'pickaxe', tier:3, drop:'diamond' },
  { key:'farmland', name:'Пахотная земля', tex:'farmland', hard:.6, tool:'shovel' },
  { key:'wheat_0', name:'Ростки пшеницы', tex:'wheat0', solid:false, opaque:false, cross:true, hard:.05, drop:'seed_wheat' },
  { key:'wheat_1', name:'Пшеница (рост)', tex:'wheat1', solid:false, opaque:false, cross:true, hard:.05, drop:'seed_wheat' },
  { key:'wheat_2', name:'Пшеница (созревает)', tex:'wheat2', solid:false, opaque:false, cross:true, hard:.05, drop:'seed_wheat' },
  { key:'wheat_3', name:'Спелая пшеница', tex:'wheat3', solid:false, opaque:false, cross:true, hard:.05, drop:'wheat' },
  { key:'carrot_crop_0', name:'Ростки моркови', tex:'carrot0', solid:false, opaque:false, cross:true, hard:.05, drop:'carrot' },
  { key:'carrot_crop_1', name:'Морковь (рост)', tex:'carrot1', solid:false, opaque:false, cross:true, hard:.05, drop:'carrot' },
  { key:'carrot_crop_2', name:'Морковь (созревает)', tex:'carrot2', solid:false, opaque:false, cross:true, hard:.05, drop:'carrot' },
  { key:'carrot_crop_3', name:'Спелая морковь', tex:'carrot3', solid:false, opaque:false, cross:true, hard:.05, drop:'carrot' },
  { key:'potato_crop_0', name:'Ростки картофеля', tex:'potato0', solid:false, opaque:false, cross:true, hard:.05, drop:'potato' },
  { key:'potato_crop_1', name:'Картофель (рост)', tex:'potato1', solid:false, opaque:false, cross:true, hard:.05, drop:'potato' },
  { key:'potato_crop_2', name:'Картофель (созревает)', tex:'potato2', solid:false, opaque:false, cross:true, hard:.05, drop:'potato' },
  { key:'potato_crop_3', name:'Спелый картофель', tex:'potato3', solid:false, opaque:false, cross:true, hard:.05, drop:'potato' },
];
BLOCKS.forEach((b, i) => { b.id = i; if (b.solid === undefined) b.solid = true; if (b.opaque === undefined) b.opaque = true; });
const B = Object.fromEntries(BLOCKS.map(b => [b.key, b.id]));

const ITEMS = {};
for (const b of BLOCKS) if (b.id && !['water','door_open','tallgrass'].includes(b.key)) ITEMS[b.key] = { name:b.name, block:b.id };
Object.assign(ITEMS, {
  stick:{name:'Палка'}, coal:{name:'Уголь'}, raw_iron:{name:'Железная крошка'}, raw_gold:{name:'Золотая крошка'},
  iron:{name:'Железный слиток'}, gold:{name:'Золотой слиток'}, crystal:{name:'Кристалл'},
  apple:{name:'Яблоко',food:4}, meat:{name:'Сырое мясо',food:3}, steak:{name:'Жаркое',food:8}, bread:{name:'Хлеб',food:5},
  saddle:{name:'Седло',max:1}, heart_of_sea:{name:'Сердце моря'}, pearl:{name:'Морская жемчужина'}, sea_glass:{name:'Морское стекло'}, mermaid_scale:{name:'Чешуя русалки'}, nautilus_shell:{name:'Раковина наутилуса'}, turtle_scute:{name:'Щиток черепахи'}, turtle_helmet:{name:'Черепаший панцирь',armor:2,airBonus:30,tint:'turtle',max:1}, prismarine_shard:{name:'Осколок призмарина'}, ink_sac:{name:'Чернильный мешок'}, treasure_chest:{name:'Сундук с сокровищами',block:B.treasure_chest,max:1}, trident:{name:'Трезубец',tool:'sword',tier:4,damage:9,max:1}, boat:{name:'Деревянная лодка',block:B.boat,max:1}, leather:{name:'Кожа'}, bone:{name:'Кость'}, silk:{name:'Паутина'}, spore:{name:'Споры'}, ember:{name:'Уголёк духа'}, coin:{name:'Монета'},
  redstone:{name:'Редстоун'}, lapis:{name:'Лазурит'}, diamond:{name:'Алмаз'},
  flint:{name:'Кремень'}, feather:{name:'Перо'}, golden_apple:{name:'Золотое яблоко',food:10}, arrow:{name:'Стрела'},
  wheat:{name:'Пшеница'}, seed_wheat:{name:'Семена пшеницы'}, fishing_rod:{name:'Удочка',tool:'fishing_rod',max:1}, fish:{name:'Сырая рыба',food:2}, salmon:{name:'Сырой лосось',food:2}, carrot:{name:'Морковь',food:3}, potato:{name:'Сырая картошка',food:1}, baked_potato:{name:'Печёный картофель',food:5}, hoe_wood:{name:'Деревянная мотыга',tool:'hoe',tier:1,tint:'wood',max:1}, hoe_stone:{name:'Каменная мотыга',tool:'hoe',tier:2,tint:'stone',max:1}, hoe_iron:{name:'Железная мотыга',tool:'hoe',tier:3,tint:'iron',max:1},
});
const TIERS = [['wood','Деревянн',1,'planks'],['stone','Каменн',2,'cobble'],['iron','Железн',3,'iron'],['crystal','Кристальн',4,'crystal'],['diamond','Алмазн',5,'diamond']];
const KINDS = [['pickaxe','ая кирка',3,2,2],['axe','ый топор',3,2,3],['shovel','ая лопата',1,2,1],['sword','ый меч',2,1,4],['hoe','ая мотыга',2,2,1]];
const RECIPES = [];
const rec = (out, n, cost, station) => RECIPES.push({ id:RECIPES.length, out, n, cost, station });
rec('turtle_helmet',1,{turtle_scute:5},'table'); rec('planks', 4, {log:1}); rec('trident',1,{diamond:2,iron:2,nautilus_shell:1},'table'); rec('boat',1,{planks:5},'table'); rec('stick', 4, {planks:2}); rec('fishing_rod',1,{stick:3,silk:2},'table'); rec('table', 1, {planks:4});
rec('torch', 4, {stick:1, coal:1}); rec('door', 1, {planks:6}, 'table'); rec('furnace', 1, {cobble:8}, 'table');
for (const [t, adj, tier, mat] of TIERS) for (const [k, noun, nMat, nStick, dmg] of KINDS) {
  const id = t + '_' + k;
  const full = adj + (k === 'axe' || k === 'sword' ? (t === 'stone' || t === 'wood' ? 'ый' : 'ый') + noun.slice(2) : noun);
  ITEMS[id] = { name:full, tool:k, tier, tint:t, damage:dmg + tier - 1, max:1 };
  rec(id, 1, { [mat]:nMat, stick:nStick }, 'table');
}
for (const [t, adj, pts, mat] of [['wood','Деревянная',3,'planks'],['iron','Железная',8,'iron'],['crystal','Кристальная',13,'crystal'],['diamond','Алмазная',16,'diamond']]) {
  ITEMS[t + '_armor'] = { name:adj + ' броня', armor:pts, tint:t, max:1 };
  rec(t + '_armor', 1, { [mat]:8 }, 'table');
}
rec('iron', 1, {raw_iron:1, coal:1}, 'furnace'); rec('gold', 1, {raw_gold:1, coal:1}, 'furnace');
rec('steak', 1, {meat:1, coal:1}, 'furnace'); rec('glass', 2, {sand:2, coal:1}, 'furnace');
rec('brick', 4, {dirt:4, coal:1}, 'furnace'); rec('lamp', 1, {glass:1, crystal:1, torch:1}, 'table');
// Дополнительные рецепты: строительные блоки, механизмы и полезные предметы.
rec('sandstone', 4, {sand:4});
rec('bookshelf', 1, {planks:6, silk:3}, 'table');
rec('arrow', 4, {stick:1, flint:1, feather:1});
rec('mossy_cobble', 1, {cobble:1, spore:1});
rec('obsidian', 1, {crystal:4, cobble:4}, 'table');
rec('golden_apple', 1, {apple:1, gold:8}, 'table');
rec('glass', 4, {sand:4, coal:1}, 'furnace');
rec('bread', 1, {wheat:3});
rec('saddle', 1, {iron:3, silk:2}, 'table');
rec('baked_potato', 1, {potato:1, coal:1}, 'furnace');


const TRADES = [
  { give:{coal:6}, get:{coin:1} }, { give:{raw_iron:3}, get:{coin:2} }, { give:{coin:1}, get:{bread:3} },
  { give:{coin:2}, get:{torch:12} }, { give:{coin:8}, get:{crystal:1} },
];
// Поручения русалки: обмен редких морских ресурсов на уникальные награды.
const MERMAID_TRADES = [
  { give:{fish:5}, get:{pearl:1} },
  { give:{ink_sac:3}, get:{nautilus_shell:2} },
  { give:{prismarine_shard:6}, get:{sea_glass:2} },
  { give:{pearl:3, nautilus_shell:2}, get:{mermaid_scale:1} },
  { give:{mermaid_scale:2, heart_of_sea:1}, get:{trident:1} },
];

// ---------- генерация мира ----------
function hash(x, y, z, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041) ^ s;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const lerp = (a, b, t) => a + (b - a) * t, fade = t => t * t * (3 - 2 * t);
function noise2(x, z, s) {
  const X = Math.floor(x), Z = Math.floor(z), u = fade(x - X), v = fade(z - Z);
  return lerp(lerp(hash(X,0,Z,s), hash(X+1,0,Z,s), u), lerp(hash(X,0,Z+1,s), hash(X+1,0,Z+1,s), u), v);
}
function noise3(x, y, z, s) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = fade(x-X), v = fade(y-Y), w = fade(z-Z);
  const q = dy => lerp(lerp(hash(X,Y+dy,Z,s), hash(X+1,Y+dy,Z,s), u), lerp(hash(X,Y+dy,Z+1,s), hash(X+1,Y+dy,Z+1,s), u), w);
  return lerp(q(0), q(1), v);
}
const inside = (x, y, z) => y >= 0 && y < H && x >= -LIMIT && x < LIMIT && z >= -LIMIT && z < LIMIT;
const local = (x, y, z) => (x & 15) + CS * ((z & 15) + CS * y);
const ckey = (cx, cz) => (cx + 1048576) * 2097152 + (cz + 1048576);

const rawHeight = (x, z, seed) => {
  const hills = noise2(x/48, z/48, seed) * 22 + noise2(x/18, z/18, seed+1) * 7 + noise2(x/7, z/7, seed+2) * 2;
  const mount = Math.max(0, noise2(x/70, z/70, seed+3) - .55) * 55;
  return Math.min(H - 12, Math.floor(14 + hills + mount));
};
// Деревни: не больше одной на участок 384×384, в начале координат есть всегда.
const villages = new Map();
function village(i, j, seed) {
  const k = seed + ':' + i + ':' + j;
  if (villages.has(k)) return villages.get(k);
  let v = null;
  const home = i === 0 && j === 0;
  if (home || hash(i, 5, j, seed+50) < .5) {
    const x = i*VIL + (home ? 0 : Math.floor(hash(i,6,j,seed)*200) - 100), z = j*VIL + (home ? 0 : Math.floor(hash(i,7,j,seed)*200) - 100);
    if (Math.abs(x) < LIMIT - 64 && Math.abs(z) < LIMIT - 64)
      v = { x, z, g: home ? SEA + 3 : Math.max(SEA + 2, Math.min(H - 20, rawHeight(x, z, seed))) };
  }
  if (villages.size > 2000) villages.clear();
  villages.set(k, v);
  return v;
}
const villageNear = (x, z, seed) => village(Math.round(x / VIL), Math.round(z / VIL), seed);

function generateChunk(seed, cx, cz) {
  const data = new Uint8Array(CS * CS * H), x0 = cx * CS, z0 = cz * CS;
  const set = (x, y, z, id) => { if (x >= x0 && x < x0+CS && z >= z0 && z < z0+CS && y >= 0 && y < H) data[local(x,y,z)] = id; };
  const get = (x, y, z) => x >= x0 && x < x0+CS && z >= z0 && z < z0+CS ? data[local(x,y,z)] : 0;
  const v = villageNear(x0 + 8, z0 + 8, seed);
  const isOcean = (x, z) => !nearVillage(x, z, 28) && noise2(x/155, z/155, seed+12) > .67;
  const heightAt = (x, z) => {
    let h = isOcean(x, z) ? 10 + Math.floor(noise2(x/31,z/31,seed+13)*7) : rawHeight(x, z, seed);
    if (v) { const d = Math.hypot(x - v.x, z - v.z); if (d < 36) h = Math.round(lerp(v.g, h, Math.max(0, (d - 22) / 14))); }
    return h;
  };
  const nearVillage = (x, z, r) => v && Math.hypot(x - v.x, z - v.z) < r;
  // Несколько климатических зон: температуры и влажность смешиваются
  // плавно, чтобы границы биомов не выглядели квадратными.
  const biomeAt = (x, z) => {
    if (nearVillage(x, z, 28)) return 'plains';
    if (isOcean(x,z)) return 'ocean';
    const t = noise2(x/92, z/92, seed+7), m = noise2(x/73, z/73, seed+8);
    const ridges = noise2(x/115, z/115, seed+9);
    if (t > .79 && m < .48) return 'badlands';
    if (t > .68 && m < .58) return 'desert';
    if (t < .25 && m > .45) return 'taiga';
    if (t < .31) return 'snow';
    if (m > .72 && t > .43) return 'swamp';
    if (m > .62 && t > .48) return 'jungle';
    if (m > .54) return 'forest';
    if (ridges > .76) return 'windswept';
    return 'plains';
  };
  for (let x = x0; x < x0+CS; x++) for (let z = z0; z < z0+CS; z++) {
    const h = heightAt(x, z), bio = biomeAt(x, z), safe = nearVillage(x, z, 28);
    for (let y = 0; y <= Math.max(h, SEA); y++) {
      let id = B.air;
      if (y === 0) id = B.bedrock;
      else if (y > h) id = B.water;
      else if (y < h - 3) {
        id = B.stone;
        if (hash(x, y, z, seed+21) < .7) {
          const r = hash(x >> 1, y >> 1, z >> 1, seed+20);
          if (r < .022) id = B.coal_ore; else if (r < .034 && y < 30) id = B.iron_ore;
          else if (r < .040 && y < 18) id = B.gold_ore; else if (r < .045 && y < 12) id = B.crystal_ore;
        }
      }
      else if (bio === 'desert' || bio === 'badlands' || h <= SEA + 1) id = (bio === 'badlands' && y < h - 2) ? B.sandstone : B.sand;
      else if (bio === 'swamp' && h <= SEA + 4 && y === h) id = B.dirt;
      else id = y === h ? (bio === 'snow' || bio === 'taiga' || h > 42 ? B.snow : B.grass) : B.dirt;
      if (y > 1 && y <= h && (h > SEA + 1 || y < h - 5) && (y < h - 8 || !safe)) {   // пещеры
        const a = noise3(x/14, y/9, z/14, seed+30) - .5;
        if (a*a < .0055) { const b = noise3(x/14, y/9, z/14, seed+31) - .5; if (a*a + b*b < .0055) id = B.air; }
      }
      data[local(x,y,z)] = id;
    }
  }
  // растительность: деревья из соседних чанков тоже заходят краями
  for (let x = x0-2; x < x0+CS+2; x++) for (let z = z0-2; z < z0+CS+2; z++) {
    const r = hash(x, 1, z, seed+40);
    if (r >= .03 && r <= .93) continue;
    const h = heightAt(x, z), bio = biomeAt(x, z);
    if (h <= SEA + 1) continue;
    const grassy = !['desert','badlands'].includes(bio);
    if (grassy) {
      const treeChance = bio === 'jungle' ? .085 : bio === 'forest' ? .045 : bio === 'taiga' ? .025 : bio === 'swamp' ? .018 : .004;
      if (r < treeChance && !nearVillage(x, z, 24)) {
        const th = (bio === 'jungle' ? 8 : bio === 'taiga' ? 6 : 4) + Math.floor(hash(x,2,z,seed) * (bio === 'jungle' ? 5 : 3));
        for (let dx=-2; dx<=2; dx++) for (let dz=-2; dz<=2; dz++) for (let dy=th-2; dy<=th+1; dy++) {
          const rad = dy >= th ? 1 : 2;
          if (Math.abs(dx) <= rad && Math.abs(dz) <= rad && !(Math.abs(dx) === rad && Math.abs(dz) === rad) && !get(x+dx,h+dy,z+dz)) set(x+dx,h+dy,z+dz,B.leaves);
        }
        for (let y = 1; y <= th; y++) set(x, h+y, z, B.log);
      } else if (r > .93 && (get(x,h,z) === B.grass || get(x,h,z) === B.snow) && !get(x,h+1,z)) set(x, h+1, z, r > .99 ? B.flower : B.tallgrass);
    } else if (r < .012 && get(x,h,z) === B.sand) for (let y = 1; y <= 3; y++) set(x, h+y, z, B.cactus);
  }
  // Подводные рифы: кораллы, ламинария и редкие морские фонари.
  for (let x=x0; x<x0+CS; x++) for (let z=z0; z<z0+CS; z++) {
    if (biomeAt(x,z)!=='ocean') continue;
    const floor=heightAt(x,z);
    if (floor>SEA-3 || hash(x,2,z,seed+61)>.16) continue;
    if (hash(x,3,z,seed+62)>.35) set(x,floor+1,z,B.coral);
    else if (hash(x,4,z,seed+63)>.45) set(x,floor+1,z,B.coral_plant);
    if (hash(x,5,z,seed+64)>.88) set(x,floor+1,z,B.kelp);
    if (hash(x,6,z,seed+65)>.992) set(x,floor+1,z,B.sea_lantern);
  }
  // Небольшие руины на морском дне, детерминированы координатами чанка.
  if (hash(cx,0,cz,seed+70)>.96) {
    const rx=x0+4+Math.floor(hash(cx,1,cz,seed+71)*8), rz=z0+4+Math.floor(hash(cx,2,cz,seed+72)*8);
    if (biomeAt(rx,rz)==='ocean') { const floor=heightAt(rx,rz);
      for(let dx=-2;dx<=2;dx++) for(let dz=-2;dz<=2;dz++) if(Math.abs(dx)+Math.abs(dz)<=3) set(rx+dx,floor+1,rz+dz,B.prismarine);
      for(const [dx,dz] of [[-2,-2],[2,-2],[-2,2],[2,2]]) for(let y=2;y<=4;y++) set(rx+dx,floor+y,rz+dz,B.prismarine);
      set(rx,floor+2,rz,B.sea_lantern);
    }
  }
  // Подводная деревня: редкий кластер домиков на морском дне.
  if (hash(cx, 0, cz, seed+120) > .994) {
    const ux=x0+8, uz=z0+8;
    if (biomeAt(ux,uz)==='ocean' && heightAt(ux,uz)<=SEA-5) {
      const floor=heightAt(ux,uz);
      for(let dx=-5;dx<=5;dx++) for(let dz=-5;dz<=5;dz++) {
        if(dx*dx+dz*dz<=30) set(ux+dx,floor+1,uz+dz,B.prismarine);
      }
      const hut=(hx,hz,r=2)=>{
        const base=heightAt(hx,hz);
        for(let dx=-r;dx<=r;dx++) for(let dz=-r;dz<=r;dz++) {
          if(Math.abs(dx)===r || Math.abs(dz)===r) for(let y=1;y<=3;y++) set(hx+dx,base+y,hz+dz,B.prismarine);
          else for(let y=1;y<=3;y++) set(hx+dx,base+y,hz+dz,B.water);
        }
        for(let dx=-r;dx<=r;dx++) for(let dz=-r;dz<=r;dz++) if(Math.abs(dx)+Math.abs(dz)<=r+1) set(hx+dx,base+4,hz+dz,B.prismarine);
        set(hx,base+2,hz,B.sea_lantern);
      };
      hut(ux-3,uz-3); hut(ux+3,uz-3); hut(ux,uz+3);
      for(let y=1;y<=6;y++) set(ux,floor+y,uz,B.prismarine);
      set(ux,floor+5,uz,B.sea_lantern);
      set(ux+1,floor+2,uz+1,B.treasure_chest);
    }
  }
  // Морской монумент: редкая компактная призматическая крепость на глубоком дне.
  if (hash(cx, 0, cz, seed+91) > .994) {
    const mx=x0+5+Math.floor(hash(cx,1,cz,seed+92)*6), mz=z0+5+Math.floor(hash(cx,2,cz,seed+93)*6);
    if (biomeAt(mx,mz)==='ocean' && heightAt(mx,mz)<=SEA-5) {
      const floor=heightAt(mx,mz);
      for(let dx=-4;dx<=4;dx++) for(let dz=-4;dz<=4;dz++) {
        if(Math.abs(dx)===4 || Math.abs(dz)===4) for(let y=1;y<=5;y++) set(mx+dx,floor+y,mz+dz,B.prismarine);
        else if(Math.abs(dx)<=2 && Math.abs(dz)<=2) for(let y=1;y<=3;y++) set(mx+dx,floor+y,mz+dz,B.prismarine);
      }
      for(const [dx,dz] of [[-3,-3],[3,-3],[-3,3],[3,3]]) { for(let y=1;y<=7;y++) set(mx+dx,floor+y,mz+dz,B.prismarine); set(mx+dx,floor+6,mz+dz,B.sea_lantern); }
      set(mx,floor+4,mz,B.sea_lantern);
    }
  }
  // Кораблекрушения: детерминированные небольшие обломки на мелководье океана.
  if (hash(cx, 0, cz, seed+81) > .982) {
    const sx=x0+4+Math.floor(hash(cx,1,cz,seed+82)*8), sz=z0+4+Math.floor(hash(cx,2,cz,seed+83)*8);
    if (biomeAt(sx,sz)==='ocean' && heightAt(sx,sz)>=SEA-5 && heightAt(sx,sz)<=SEA-1) {
      const floor=heightAt(sx,sz);
      for(let dx=-3;dx<=3;dx++) for(let dz=-2;dz<=2;dz++) {
        if(Math.abs(dx)+Math.abs(dz)>4) continue;
        const broken=hash(sx+dx,4,sz+dz,seed+84)>.22;
        if(broken) set(sx+dx,floor+1,sz+dz,B.planks);
      }
      for(const [dx,dz] of [[-2,-1],[2,-1],[-2,1],[2,1]]) for(let y=2;y<=3;y++) set(sx+dx,floor+y,sz+dz,B.log);
      set(sx+1,floor+1,sz,B.treasure_chest);
    }
  }
  // Затопленные пещеры: редкие камеры под глубоким океанским дном с кристаллами и тайником.
  if (hash(cx, 0, cz, seed+101) > .965) {
    const ux=x0+5+Math.floor(hash(cx,1,cz,seed+102)*6), uz=z0+5+Math.floor(hash(cx,2,cz,seed+103)*6);
    if (biomeAt(ux,uz)==='ocean' && heightAt(ux,uz)<=SEA-6) {
      const floor=heightAt(ux,uz), cy=floor-4;
      for(let dx=-4;dx<=4;dx++) for(let dz=-4;dz<=4;dz++) for(let dy=-2;dy<=2;dy++) {
        const d=dx*dx/16+dz*dz/16+dy*dy/4;
        if(d<=1 && cy+dy>1) set(ux+dx,cy+dy,uz+dz,B.water);
        else if(d>1 && d<1.38 && hash(ux+dx,cy+dy,uz+dz,seed+104)>.78 && cy+dy>1) set(ux+dx,cy+dy,uz+dz,B.crystal_ore);
      }
      // Затопленный вход соединяет камеру с морским дном.
      for(let y=cy+2;y<=floor;y++) set(ux,y,uz,B.water);
      set(ux,cy,uz,B.sea_lantern);
      set(ux+1,cy-1,uz,B.treasure_chest);
      for(const [dx,dz] of [[-2,-2],[2,-2],[-2,2],[2,2]]) set(ux+dx,floor+1,uz+dz,B.prismarine);
    }
  }
  // Затонувший храм: редкая небольшая призматическая постройка с сокровищницей.
  if (hash(cx, 0, cz, seed+111) > .996) {
    const tx=x0+5+Math.floor(hash(cx,1,cz,seed+112)*6), tz=z0+5+Math.floor(hash(cx,2,cz,seed+113)*6);
    if (biomeAt(tx,tz)==='ocean' && heightAt(tx,tz)<=SEA-5) {
      const floor=heightAt(tx,tz);
      for(let dx=-3;dx<=3;dx++) for(let dz=-3;dz<=3;dz++) {
        const edge=Math.abs(dx)===3 || Math.abs(dz)===3;
        if(edge) for(let y=1;y<=4;y++) set(tx+dx,floor+y,tz+dz,B.prismarine);
        else if(Math.abs(dx)<=1 && Math.abs(dz)<=1) set(tx+dx,floor+1,tz+dz,B.prismarine);
      }
      for(const [dx,dz] of [[-3,-3],[3,-3],[-3,3],[3,3]]) {
        for(let y=1;y<=6;y++) set(tx+dx,floor+y,tz+dz,B.prismarine);
        set(tx+dx,floor+5,tz+dz,B.sea_lantern);
      }
      set(tx,floor+2,tz,B.sea_lantern);
      set(tx+1,floor+1,tz,B.treasure_chest);
    }
  }
  if (v && Math.abs(x0 + 8 - v.x) < 48 && Math.abs(z0 + 8 - v.z) < 48) {
    const g = v.g;
    const house = (hx, hz) => {
      for (let dx=-3; dx<=3; dx++) for (let dz=-3; dz<=3; dz++) {
        for (let y = g-4; y < g; y++) set(hx+dx, y, hz+dz, B.dirt);
        set(hx+dx, g, hz+dz, B.cobble);
        for (let y = g+1; y < g+10; y++) set(hx+dx, y, hz+dz, B.air);
        const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3, corner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
        if (edge) for (let y = 1; y <= 3; y++) set(hx+dx, g+y, hz+dz, corner ? B.log : (y === 2 && (dx === 0 || dz === 0)) ? B.glass : B.planks);
      }
      for (let l = 0; l < 4; l++) for (let dx=-3+l; dx<=3-l; dx++) for (let dz=-3+l; dz<=3-l; dz++)
        if (l === 3 || Math.abs(dx) === 3-l || Math.abs(dz) === 3-l) set(hx+dx, g+4+l, hz+dz, B.brick);
      set(hx, g+1, hz+3, B.door); set(hx, g+2, hz+3, B.door);
      set(hx-2, g+1, hz-2, B.table); set(hx-1, g+1, hz-2, B.furnace); set(hx+2, g+2, hz+2, B.torch);
      set(hx+2, g+1, hz+2, B.planks);
    };
    house(v.x-12, v.z-9); house(v.x+12, v.z-9); house(v.x, v.z-16);
    for (const [dx, dz] of [[-5,-4],[5,-4]]) { set(v.x+dx, g+1, v.z+dz, B.log); set(v.x+dx, g+2, v.z+dz, B.log); set(v.x+dx, g+3, v.z+dz, B.lamp); }
  }
  return data;
}

// Набор загруженных чанков. make(cx,cz) создаёт чанк по требованию (на клиенте не задаётся).
class World {
  constructor(make) { this.chunks = new Map(); this.make = make; this.lastKey = null; this.last = null; }
  chunk(cx, cz) {
    const k = ckey(cx, cz);
    if (k === this.lastKey) return this.last;
    let c = this.chunks.get(k);
    if (!c && this.make) { c = { cx, cz, data:this.make(cx, cz) }; this.chunks.set(k, c); }
    if (c) { this.lastKey = k; this.last = c; }
    return c;
  }
  add(cx, cz, data) { this.chunks.set(ckey(cx, cz), { cx, cz, data }); this.lastKey = null; }
  has(cx, cz) { return this.chunks.has(ckey(cx, cz)); }
  drop(cx, cz) { this.chunks.delete(ckey(cx, cz)); this.lastKey = null; }
  // незагруженная область и всё за границей мира — сплошная порода
  get(x, y, z) {
    if (y >= H) return 0;
    if (!inside(x, y, z)) return B.bedrock;
    const c = this.chunk(x >> 4, z >> 4);
    return c ? c.data[local(x, y, z)] : B.bedrock;
  }
  set(x, y, z, v) { if (!inside(x, y, z)) return; const c = this.chunk(x >> 4, z >> 4); if (c) c.data[local(x, y, z)] = v; }
}

// ---------- физика ----------
const solidAt = (world, x, y, z) => BLOCKS[world.get(x, y, z)].solid;
function collides(world, x, y, z, r, h) {
  for (let bx = Math.floor(x-r); bx <= Math.floor(x+r); bx++)
    for (let by = Math.floor(y); by <= Math.floor(y+h-1e-4); by++)
      for (let bz = Math.floor(z-r); bz <= Math.floor(z+r); bz++)
        if (solidAt(world, bx, by, bz)) return true;
  return false;
}
// Двигает тело по одной оси; возвращает true, если упёрлись.
function moveAxis(world, e, axis, d, r, h) {
  const steps = Math.max(1, Math.ceil(Math.abs(d) / .2));
  for (let i = 0; i < steps; i++) {
    const old = e[axis]; e[axis] += d / steps;
    if (collides(world, e.x, e.y, e.z, r, h)) { e[axis] = old; return true; }
  }
  return false;
}

root.G = { SIZE, LIMIT, H, SEA, CS, VIL, BLOCKS, B, ITEMS, RECIPES, TRADES, MERMAID_TRADES, TIERS, local, ckey, inside, generateChunk, villageNear, World, collides, moveAxis };
if (typeof module !== 'undefined') module.exports = root.G;
})(typeof globalThis !== 'undefined' ? globalThis : this);
