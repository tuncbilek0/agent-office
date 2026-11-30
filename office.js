/* Ajan Ofisi — dünya: bina planı, çizim, ajan davranışları, kamera.
   app.js bu dosyadaki fonksiyonları ve aşağıdaki ortak durumu kullanır. */

// ---------- ortak durum ----------
let data = null;          // sunucudan gelen son durum
let sel = null;           // { agentId, roomId, roomIdx, common, entId }
let filter = null;        // durum filtresi
let world = null;
const ents = new Map();
const settings = Object.assign({ sound: true, notify: false, names: 'auto', night: 'auto', side: true }, (() => {
  try { return JSON.parse(localStorage.getItem('settings') || '{}'); } catch { return {}; }
})());
function saveSettings() { try { localStorage.setItem('settings', JSON.stringify(settings)); } catch {} }

const STATUS = {
  calisiyor: { label: 'Çalışıyor', color: '#5ad08a', icon: '⚡' },
  bekliyor:  { label: 'Sıra sende', color: '#ffc94d', icon: '✋' },
  bosta:     { label: 'Boşta', color: '#7fb2ff', icon: '☕' },
  uyuyor:    { label: 'Uyuyor', color: '#8d84a0', icon: '💤' },
};
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const rnd = (a, b) => a + Math.random() * (b - a);
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16), c = (v) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
function toolVerb(tool) {
  const t = (tool || '').toLowerCase();
  if (/browser|chrome|navigate|screenshot|preview|computer/.test(t)) return 'tarayıcıda…';
  if (/web|search|fetch|firecrawl/.test(t)) return 'araştırıyor…';
  if (/read|grep|glob/.test(t)) return 'okuyor…';
  if (/edit|write|notebook/.test(t)) return 'yazıyor…';
  if (/bash|powershell|terminal/.test(t)) return 'komut çalıştırıyor…';
  if (/agent|task/.test(t)) return 'ekip kuruyor…';
  if (/artifact/.test(t)) return 'sayfa yayınlıyor…';
  return 'düşünüyor…';
}
function toolName(tool) {
  if (/chrome|browser|computer|navigate|screenshot|preview/i.test(tool || '')) return 'Tarayıcı';
  const t = (tool || '').split('__').pop();
  const map = { Read: 'Dosya okuma', Write: 'Dosya yazma', Edit: 'Düzenleme', Bash: 'Komut', PowerShell: 'PowerShell', Grep: 'Arama', Glob: 'Dosya bulma',
    WebSearch: 'Web araması', WebFetch: 'Web sayfası', Agent: 'Alt ajan', Artifact: 'Sayfa yayını', browser_batch: 'Tarayıcı', computer: 'Tarayıcı', navigate: 'Tarayıcı' };
  return map[t] || t.replace(/_/g, ' ');
}

/* =====================================================================
   BİNA PLANI
   ===================================================================== */
const T = 16, FLOOR_H = 9, STRIP = FLOOR_H + 1, WING = 1 + STRIP + 1 + 3 + 1 + STRIP, M = 6;
const W_WALL = 1, W_FLOOR = 2, W_BLOCK = 3;
const COMMON = {
  lobby:   { name: 'Resepsiyon', w: 12, floor: 'marble', wall: '#e4dccb', info: 'Binanın girişi. Ofisten verilen yeni görevlerin ajanları buradan girer.' },
  meeting: { name: 'Toplantı odası', w: 14, floor: 'carpet', wall: '#bcd7e6', glass: true, info: 'Ajanların fikir alışverişi yaptığı oda.' },
  kitchen: { name: 'Mutfak', w: 14, floor: 'tile', wall: '#efe0bb', info: 'Kahve, çay ve atıştırmalık.' },
  lounge:  { name: 'Dinlenme alanı', w: 16, floor: 'carpet2', wall: '#cbb9dd', info: 'Kanepeler, TV ve pinpon masası.' },
  server:  { name: 'Sunucu odası', w: 8, floor: 'concrete', wall: '#9aa3ad', info: 'Işıklar hiç sönmez.' },
  wc:      { name: 'WC', w: 7, floor: 'tile2', wall: '#cfe2e8', info: '' },
  storage: { name: 'Depo', w: 0, floor: 'concrete', wall: '#a99b88', info: 'Kutular ve eski dosyalar.' },
};
const OFFICE_WALLS = ['#e2d3b8', '#d6dccb', '#d9cfe0', '#e6d0c2', '#cddbe0', '#e0dcc6'];
const OFFICE_FLOORS = ['wood', 'wood2', 'wood', 'carpet3'];

function planBuilding(projectRooms, agents) {
  const byRoom = new Map(projectRooms.map((r) => [r.id, agents.filter((a) => a.roomId === r.id).sort((x, y) => y.lastActivity - x.lastActivity)]));
  const offices = projectRooms.map((r) => {
    const n = byRoom.get(r.id).length + (r.dir ? 1 : 0);          // +1 misafir masası (ofisten verilen görevler için)
    const cols = Math.max(1, Math.ceil(n / 2));
    const big = r.custom && (r.size === 'buyuk' || r.style === 'sinif');
    return { kind: 'office', room: r, agents: byRoom.get(r.id), w: big ? Math.max(24, cols * 3 + 18) : Math.max(10, cols * 3 + 4) };
  });
  offices.sort((a, b) => (b.room.custom ? 1 : 0) - (a.room.custom ? 1 : 0));   // özel odalar önde: ilk kanatta yer alsın
  const half = Math.ceil(offices.length / 2);
  const c = (k) => ({ kind: k, w: COMMON[k].w });
  const items = [c('lobby'), c('meeting'), ...offices.slice(0, half), c('kitchen'), c('lounge'), ...offices.slice(half), c('server'), c('wc')];
  const total = items.reduce((s, it) => s + it.w + 1, 0);
  let strips = Math.max(2, Math.round(Math.sqrt(total / 21)));
  if (strips % 2) strips++;
  const maxInner = Math.max(...items.map((i) => i.w + 1), Math.ceil(total / strips) + 6);
  const rows = [];
  let cur = [], used = 0;
  for (const it of items) {
    if (used + it.w + 1 > maxInner && cur.length) { rows.push(cur); cur = []; used = 0; }
    cur.push(it); used += it.w + 1;
  }
  rows.push(cur);
  if (rows.length % 2) rows.push([]);
  return { rows, wings: rows.length / 2, innerW: Math.max(...rows.map((r) => r.reduce((s, it) => s + it.w + 1, 0))) };
}

function buildWorld(projectRooms, agents) {
  const plan = planBuilding(projectRooms, agents);
  const BX = M, BY = M, XR = 5;
  const bw = XR + plan.innerW + 1, bh = plan.wings * WING + 1;
  const gw = bw + 2 * M, gh = bh + 2 * M;
  const walk = new Uint8Array(gw * gh), floor = new Array(gw * gh).fill(null), roomAt = new Int16Array(gw * gh).fill(-1);
  const W = { gw, gh, walk, floor, roomAt, rooms: [], desks: [], pois: [], racks: [], decor: [], doors: [], clocks: [], coffee: [], tvs: [],
    lights: [], corridorTiles: [], bx: BX, by: BY, bw, bh };
  const idx = (x, y) => y * gw + x;
  const set = (x, y, w, f) => { walk[idx(x, y)] = w; if (f !== undefined) floor[idx(x, y)] = f; };
  const fill = (x, y, w, h, kind, f) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, kind, f); };

  fill(BX, BY, bw, bh, W_WALL);
  fill(BX + 1, BY + 1, 3, bh - 2, W_FLOOR, 'hall');
  set(BX + 2, BY + bh - 1, W_FLOOR, 'door');
  W.entrance = { x: BX + 2, y: BY + bh - 1 };
  for (let y = BY + 3; y < BY + bh - 2; y += 7) W.lights.push({ x: (BX + 2.5) * T, y: y * T, r: 5, kind: 'corr' });

  plan.rows.forEach((row, r) => {
    const wing = Math.floor(r / 2), top = r % 2 === 0;
    const wy = BY + wing * WING, corrY = wy + 1 + STRIP + 1;
    if (top) {
      fill(BX + 4, corrY, bw - 5, 3, W_FLOOR, 'corridor');
      const cx = BX + XR + Math.floor(plan.innerW / 2);
      W.decor.push({ t: 'cooler', x: cx, y: corrY });
      set(cx, corrY, W_BLOCK);
      W.pois.push({ x: cx, y: corrY + 1, pose: 'stand', say: 'Su sebili sohbeti', dir: 'up', area: 'Koridor' });
      W.pois.push({ x: cx + 1, y: corrY + 1, pose: 'stand', say: 'Hafta sonu planı?', dir: 'left', area: 'Koridor' });
      W.decor.push({ t: 'vending', x: BX + bw - 2, y: corrY });
      set(BX + bw - 2, corrY, W_BLOCK);
      W.pois.push({ x: BX + bw - 3, y: corrY, pose: 'stand', say: 'Otomattan çikolata', dir: 'right', area: 'Koridor' });
      W.decor.push({ t: 'plant', x: BX + bw - 2, y: corrY + 2 });
      set(BX + bw - 2, corrY + 2, W_BLOCK);
      for (let x = BX + 8; x < BX + bw - 3; x += 9) W.lights.push({ x: x * T, y: (corrY + 1.5) * T, r: 5, kind: 'corr' });
    }
    const ry = top ? wy + 1 : corrY + 4;
    let x = BX + XR;
    const placeRoom = (it, w) => {
      const room = { kind: it.kind, x, y: ry, w, h: STRIP, top, project: it.room || null, agents: it.agents || [] };
      room.name = it.room ? it.room.name : COMMON[it.kind].name;
      room.style = Object.assign({}, COMMON[it.kind] || {});
      if (it.kind === 'office') room.style = { floor: OFFICE_FLOORS[hash(room.name) % OFFICE_FLOORS.length], wall: OFFICE_WALLS[hash(room.name) % OFFICE_WALLS.length] };
      const id = W.rooms.length;
      room.idx = id;
      W.rooms.push(room);
      fill(x, ry + 1, w, FLOOR_H, W_FLOOR, room.style.floor);
      for (let j = ry; j < ry + STRIP; j++) for (let i = x; i < x + w; i++) roomAt[idx(i, j)] = id;
      room.doorX = x + Math.floor(w / 2);
      room.doorY = top ? ry + STRIP : ry - 1;
      set(room.doorX, room.doorY, W_FLOOR, 'door');
      W.doors.push({ x: room.doorX, y: room.doorY, room });
      if (!top) set(room.doorX, ry, W_FLOOR, room.style.floor);
      // tavan lambaları
      const n = Math.max(1, Math.round(w / 7));
      for (let k = 0; k < n; k++) W.lights.push({ x: (x + (k + 0.5) * w / n) * T, y: (ry + 5) * T, r: Math.min(5.5, w / n * 0.75 + 1.5), kind: 'room', room });
      furnish(W, room, set);
      x += w + 1;
    };
    for (const it of row) placeRoom(it, it.w);
    const left = BX + XR + plan.innerW - x;
    if (left >= 4) placeRoom({ kind: 'storage' }, left);
  });
  for (let w = 0; w < plan.wings; w++) fill(BX + 4, BY + w * WING + 1 + STRIP + 1, 1, 3, W_FLOOR, 'corridor');
  W.decor.push({ t: 'plant', x: BX + 1, y: BY + 1 }, { t: 'plant', x: BX + 3, y: BY + 1 });
  set(BX + 1, BY + 1, W_BLOCK); set(BX + 3, BY + 1, W_BLOCK);
  for (let i = 0; i < gw * gh; i++) if (walk[i] === W_FLOOR && (floor[i] === 'corridor' || floor[i] === 'hall')) W.corridorTiles.push(i);
  W.staticCanvas = drawStatic(W);
  W.miniCanvas = (() => {
    const s = 220 / (gw * T), c = document.createElement('canvas');
    c.width = Math.round(gw * T * s); c.height = Math.round(gh * T * s);
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(W.staticCanvas, 0, 0, c.width, c.height);
    return c;
  })();
  return W;
}

/* Oda içi döşeme. "Kapı aşağıda" kabul edilerek yazılır; kapısı yukarıda olan odalarda dikeyde aynalanır. */
function furnish(W, room, set) {
  const X = room.x, Y0 = room.y + 1;
  const fyAbs = (fy, h = 1) => room.top ? Y0 + fy : Y0 + (FLOOR_H - 1 - fy) - (h - 1);
  const block = (fx, fy, w, h, t, extra = {}) => {
    const y = fyAbs(fy, h);
    for (let j = y; j < y + h; j++) for (let i = X + fx; i < X + fx + w; i++) set(i, j, W_BLOCK);
    W.decor.push(Object.assign({ t, x: X + fx, y, w, h, room }, extra));
  };
  const deco = (fx, fy, w, h, t, extra = {}) => W.decor.push(Object.assign({ t, x: X + fx, y: fyAbs(fy, h), w, h, room }, extra));
  const poi = (fx, fy, pose, say, dir) => W.pois.push({ x: X + fx, y: fyAbs(fy), pose, say, dir: room.top ? dir : ({ up: 'down', down: 'up' }[dir] || dir), room, area: room.name });
  const w = room.w;
  if (room.kind === 'office' && room.project && room.project.style === 'sinif') return furnishClassroom(W, room, set);
  switch (room.kind) {
    case 'office': {
      const seats = room.agents.map((a) => ({ agentId: a.id }));
      if (room.project && room.project.dir) seats.push({ agentId: 'hot:' + room.project.id, hot: true });
      const cols = Math.max(1, Math.ceil(seats.length / 2));
      const sx = Math.floor((w - cols * 3) / 2);
      seats.forEach((s, k) => {
        const c = k % cols, r = Math.floor(k / cols), fx = sx + c * 3, base = r * 4;
        const chairY = room.top ? Y0 + base + 1 : Y0 + 1 + base + 1, deskY = chairY + 1;
        for (let i = 0; i < 3; i++) set(X + fx + i, deskY, W_BLOCK);
        W.desks.push({ agentId: s.agentId, hot: !!s.hot, x: X + fx, y: deskY, chair: { x: X + fx + 1, y: chairY }, room });
      });
      block(0, 0, 1, 1, 'plant');
      block(w - 1, 0, 1, 1, 'plant');
      if (w >= 12) block(w - 1, 4, 1, 1, 'printer');
      room.wallDecor = ['window', 'shelf', 'board', 'clock', 'window'];
      break;
    }
    case 'kitchen':
      block(1, 0, 9, 1, 'counter');
      W.coffee.push({ x: (X + 2) * T + 8, y: fyAbs(0) * T - 8 });
      block(11, 0, 2, 2, 'fridge');
      poi(2, 1, 'stand', 'Kahve alıyor ☕', 'up');
      poi(6, 1, 'stand', 'Bulaşıklar yine birikmiş', 'up');
      poi(10, 1, 'stand', 'Atıştırmalık arıyor', 'right');
      block(3, 4, 2, 2, 'table');
      block(8, 4, 2, 2, 'table');
      for (const [fx, fy] of [[2, 4], [5, 4], [2, 5], [5, 5], [7, 4], [10, 4], [7, 5], [10, 5]])
        poi(fx, fy, 'sit', ['Afiyet olsun', 'Öğle arası', 'Sohbet ediyor', 'Çay demledim'][(fx + fy) % 4], fx === 2 || fx === 7 ? 'right' : 'left');
      block(0, 8, 1, 1, 'plant');
      block(13, 8, 1, 1, 'bin');
      room.wallDecor = ['window', 'clock', 'menu'];
      break;
    case 'lounge':
      deco(1, 1, 8, 6, 'rug');
      block(2, 1, 5, 1, 'sofa');
      for (let fx = 2; fx <= 6; fx++) poi(fx, 2, 'sit', ['Dinleniyor', 'Telefonda', 'Kitap okuyor', 'Kestiriyor', 'Maç izliyor'][fx - 2], 'down');
      block(3, 4, 3, 1, 'ctable');
      block(3, 6, 3, 1, 'tv');
      W.tvs.push({ x: (X + 3) * T + 8, y: fyAbs(6) * T - 4, w: 3 * T - 16, flip: !room.top });
      block(10, 3, 4, 2, 'pingpong');
      poi(9, 3, 'stand', 'Pinpon 🏓', 'right');
      poi(14, 4, 'stand', 'Pinpon 🏓', 'left');
      block(12, 7, 1, 1, 'beanbag');
      block(14, 7, 1, 1, 'beanbag');
      poi(13, 6, 'stand', 'Oyun izliyor', 'down');
      block(15, 0, 1, 1, 'plant');
      block(0, 8, 1, 1, 'plant');
      block(15, 8, 1, 1, 'arcade');
      poi(14, 8, 'stand', 'Atari oynuyor 🕹️', 'right');
      room.wallDecor = ['window', 'shelf', 'art', 'art'];
      break;
    case 'meeting':
      block(3, 3, 8, 3, 'mtable');
      for (const fx of [3, 5, 7, 9]) poi(fx, 2, 'sit', 'Toplantıda 💬', 'down');
      for (const fx of [4, 6, 8, 10]) poi(fx, 6, 'sit', 'Fikir paylaşıyor', 'up');
      block(0, 0, 1, 1, 'plant');
      block(13, 0, 1, 1, 'plant');
      room.wallDecor = ['screen', 'board'];
      break;
    case 'lobby':
      deco(2, 3, 8, 4, 'logorug');
      block(3, 1, 6, 1, 'reception');
      block(1, 7, 4, 1, 'sofa');
      poi(1, 6, 'sit', 'Misafiri bekliyor', 'up');
      poi(3, 6, 'sit', 'Misafiri bekliyor', 'up');
      poi(6, 2, 'stand', 'Resepsiyonla sohbet', 'up');
      block(0, 0, 1, 1, 'plant');
      block(11, 0, 1, 1, 'plant');
      block(11, 7, 1, 1, 'plant');
      room.wallDecor = ['logo', 'clock'];
      break;
    case 'server':
      for (const [fx, fy] of [[1, 1], [5, 1], [1, 5], [5, 5]]) { block(fx, fy, 2, 2, 'rack'); W.racks.push({ x: room.x + fx, y: fyAbs(fy, 2) }); }
      poi(3, 4, 'stand', 'Sunucu bakımı 🔧', 'left');
      room.wallDecor = [];
      break;
    case 'wc':
      block(0, 0, 6, 3, 'stalls');
      block(6, 0, 1, 2, 'sink');
      poi(5, 4, 'stand', 'Lavaboda', 'up');
      room.wallDecor = ['mirror'];
      break;
    case 'storage': {
      const rng = mulberry(room.x * 31 + room.y);
      for (let i = 0; i < Math.floor(w * 1.2); i++) {
        const fx = Math.floor(rng() * w), fy = Math.floor(rng() * 6);
        if (Math.abs(fx - Math.floor(w / 2)) < 1) continue;
        block(fx, fy, 1, 1, 'box');
      }
      room.wallDecor = ['shelf'];
      break;
    }
  }
}

/* Büyük sınıf odası (config.json'da style: "sinif"): solda eğitmen masaları, ortada tahta ve kürsü,
   sağda öğrenci sıraları, köşede kitap okuma alanı. Diğer ajanlar derse gelip sıralara oturabilir. */
function furnishClassroom(W, room, set) {
  // Tahta her zaman kuzey duvarda olduğu için bu oda aynalanmaz: fy=0 tahtanın hemen önü.
  const X = room.x, Y0 = room.y + 1, w = room.w, doorFx = room.doorX - X;
  const B = (fx, fy, bw, bh, t) => {
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) set(X + fx + i, Y0 + fy + j, W_BLOCK);
    W.decor.push({ t, x: X + fx, y: Y0 + fy, w: bw, h: bh, room });
  };
  const D = (fx, fy, bw, bh, t) => W.decor.push({ t, x: X + fx, y: Y0 + fy, w: bw, h: bh, room });
  const P = (fx, fy, pose, say, dir, teach) => W.pois.push({ x: X + fx, y: Y0 + fy, pose, say, dir, room, area: room.name, teach: !!teach });
  // eğitmen masaları: solda, aralarında boşluk (isim etiketleri çakışmasın)
  room.agents.forEach((a, k) => {
    const fx = 1 + (k % 2) * 4, chairY = Y0 + 1 + Math.floor(k / 2) * 3, deskY = chairY + 1;
    for (let i = 0; i < 3; i++) set(X + fx + i, deskY, W_BLOCK);
    W.desks.push({ agentId: a.id, x: X + fx, y: deskY, chair: { x: X + fx + 1, y: chairY }, room });
  });
  const lx = 9;                                           // ders alanının sol kenarı
  D(lx, 0, w - lx - 1, 2, 'stage');
  B(lx + 1, 0, 2, 1, 'lectern');
  P(lx + 4, 1, 'stand', 'Ders anlatıyor 📚', 'down', true);
  P(lx + 8, 1, 'stand', 'Tahtaya yazıyor ✍️', 'up', true);
  // öğrenci sıraları tahtaya bakar; kapı sütunu boş kalır
  for (const fy of [3, 5]) {
    let a = lx;
    while (a < w - 2) {
      let b = Math.min(a + 4, w - 2);
      if (doorFx >= a && doorFx <= b) b = doorFx - 1;     // kapıdan gelen yolu kapatma
      if (b >= a) {
        B(a, fy, b - a + 1, 1, 'sdesk');
        for (let fx = a; fx <= b; fx += 2) {
          D(fx, fy + 1, 1, 1, 'stool');
          P(fx, fy + 1, 'sit', ['Derste 📝', 'Not alıyor', 'Soru soruyor 🙋', 'Dinliyor'][(fx + fy) % 4], 'up');
        }
      }
      a = Math.max(b, doorFx) + 2;
    }
  }
  // kitap köşesi (sol alt)
  D(0, 5, 7, 3, 'rug2');
  B(0, 5, 1, 3, 'bookcase');
  B(4, 7, 1, 1, 'beanbag');
  P(2, 6, 'sit', 'Kitap okuyor 📖', 'down');
  P(5, 6, 'sit', 'Ders hazırlıyor', 'down');
  B(w - 1, 0, 1, 1, 'plant');
  if (doorFx !== w - 1) B(w - 1, 8, 1, 1, 'plant');
  room.wallDecor = ['window', 'shelf', 'window', 'bigboard', 'clock', 'window'];
}

/* =====================================================================
   SABİT KATMAN
   ===================================================================== */
const FLOOR_COL = {
  wood: ['#b98a5a', '#a87a4c'], wood2: ['#9c6b44', '#8a5c38'], carpet3: ['#56707a', '#4d6670'], marble: ['#ebe6dc', '#d9d2c4'],
  carpet: ['#5f7392', '#566a88'], carpet2: ['#7a6292', '#6f5786'], tile: ['#efe8d8', '#ddd4c0'], tile2: ['#e2eef2', '#cddde3'],
  concrete: ['#8e949b', '#848a91'], hall: ['#cfc6b4', '#c3baa7'], corridor: ['#cfc6b4', '#c3baa7'], door: ['#a77a4a', '#8b6238'],
};
function drawStatic(W) {
  const cv = document.createElement('canvas');
  cv.width = W.gw * T; cv.height = W.gh * T;
  const g = cv.getContext('2d');
  const rng = mulberry(7);
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

  // bahçe, çiçekler, yol, otopark
  r(0, 0, cv.width, cv.height, '#5b8f4a');
  for (let i = 0; i < W.gw * W.gh / 2.5; i++) r(Math.floor(rng() * cv.width), Math.floor(rng() * cv.height), 2, 2, rng() < .5 ? '#6aa058' : '#4f8040');
  for (let i = 0; i < W.gw * 0.8; i++) {
    const x = rng() * cv.width, y = rng() * cv.height;
    const inB = x > (W.bx - 1) * T && x < (W.bx + W.bw + 1) * T && y > (W.by - 1) * T && y < (W.by + W.bh + 1) * T;
    if (!inB) r(x, y, 3, 3, ['#ffd84d', '#ff8fb0', '#ffffff', '#c58bff'][Math.floor(rng() * 4)]);
  }
  r(W.entrance.x * T - T, W.entrance.y * T, T * 3, (W.gh - W.entrance.y) * T, '#c9b896');
  for (let y = W.entrance.y * T + 8; y < cv.height; y += 12) r(W.entrance.x * T - T + 2, y, T * 3 - 4, 1, '#b8a682');
  // otopark (girişin sağı, binanın altı)
  const py = (W.by + W.bh + 1) * T + 6, px0 = (W.entrance.x + 4) * T;
  r(px0, py, Math.min(14 * T, (W.gw - W.entrance.x - 6) * T), 3 * T, '#5d6168');
  for (let i = 0; i < 6; i++) {
    const x = px0 + 6 + i * 36;
    if (x > px0 + 13 * T) break;
    r(x, py + 4, 2, 3 * T - 8, '#e8e8e0');
    if (i < 5 && (i * 7) % 3 !== 1) { const col = ['#c84b4b', '#4b7bc8', '#e0e0e0', '#3a3a3a', '#d8b04b'][i % 5]; r(x + 8, py + 8, 20, 30, col); r(x + 10, py + 14, 16, 8, '#9fc5d8'); }
  }
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(W.bx * T + 10, W.by * T + 10, W.bw * T, W.bh * T);
  const trees = [];
  for (let i = 0; i < 90; i++) {
    const x = rng() * W.gw, y = rng() * W.gh;
    const inside = x > W.bx - 1.5 && x < W.bx + W.bw + .5 && y > W.by - 1.5 && y < W.by + W.bh + 4.5;
    const onPath = Math.abs(x - W.entrance.x - .5) < 3 && y > W.entrance.y;
    if (!inside && !onPath) trees.push([x * T, y * T, 10 + rng() * 9]);
  }
  trees.sort((a, b) => a[1] - b[1]);
  for (const [x, y, s] of trees) {
    g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x + 4, y + s * .9, s, s * .45, 0, 0, 7); g.fill();
    r(x - 2, y, 4, s * .8, '#6b4a2b');
    g.fillStyle = '#3f7a37'; g.beginPath(); g.arc(x, y - s * .2, s, 0, 7); g.fill();
    g.fillStyle = '#4f9142'; g.beginPath(); g.arc(x - s * .3, y - s * .5, s * .6, 0, 7); g.fill();
    g.fillStyle = '#5fa752'; g.beginPath(); g.arc(x - s * .45, y - s * .65, s * .25, 0, 7); g.fill();
  }

  for (let y = 0; y < W.gh; y++) for (let x = 0; x < W.gw; x++) {
    const i = y * W.gw + x, f = W.floor[i];
    if (W.walk[i] === 0) continue;
    const px = x * T, py2 = y * T;
    if (W.walk[i] === W_WALL) continue;
    const [a, b] = FLOOR_COL[f] || FLOOR_COL.hall;
    r(px, py2, T, T, a);
    if (f === 'wood' || f === 'wood2') { r(px, py2 + ((x % 2) * 8), T, 1, b); r(px + ((y * 5 + x * 3) % 16), py2, 1, T, b); }
    else if (f === 'tile' || f === 'tile2') { r(px, py2, 8, 8, b); r(px + 8, py2 + 8, 8, 8, b); }
    else if (f === 'marble') { if ((x * 7 + y * 3) % 5 === 0) r(px + 3, py2 + 5, 7, 1, b); r(px, py2, T, 1, b); r(px, py2, 1, T, b); }
    else if (f === 'carpet' || f === 'carpet2' || f === 'carpet3' || f === 'concrete') { for (let k = 0; k < 4; k++) r(px + Math.floor(rng() * 15), py2 + Math.floor(rng() * 15), 1, 1, b); }
    else if (f === 'corridor' || f === 'hall') { r(px, py2, T, 1, b); }
  }
  for (let y = 0; y < W.gh; y++) for (let x = 0; x < W.gw; x++) {
    const f = W.floor[y * W.gw + x];
    if (f === 'corridor' && W.floor[(y - 1) * W.gw + x] === 'corridor' && W.floor[(y + 1) * W.gw + x] === 'corridor') { r(x * T, y * T + 3, T, 10, '#a35d4f'); r(x * T, y * T + 4, T, 1, '#c27a6a'); r(x * T, y * T + 11, T, 1, '#c27a6a'); }
    if (f === 'hall' && W.floor[y * W.gw + x - 1] === 'hall' && W.floor[y * W.gw + x + 1] === 'hall') { r(x * T + 3, y * T, 10, T, '#a35d4f'); r(x * T + 4, y * T, 1, T, '#c27a6a'); r(x * T + 11, y * T, 1, T, '#c27a6a'); }
  }
  // duvarlar: üst yüz + gölge
  for (let y = 0; y < W.gh; y++) for (let x = 0; x < W.gw; x++) {
    if (W.walk[y * W.gw + x] !== W_WALL) continue;
    r(x * T, y * T, T, T, '#4a4155');
    r(x * T, y * T, T, 2, '#5d5369');
    if (W.walk[(y + 1) * W.gw + x] === W_FLOOR) r(x * T, (y + 1) * T, T, 3, 'rgba(0,0,0,.18)');
  }
  for (const room of W.rooms) {
    const fx = room.x * T, fy = room.y * T, w = room.w * T, wall = room.style.wall;
    r(fx, fy, w, T, wall);
    r(fx, fy + T - 3, w, 3, shade(wall, -45));
    r(fx, fy, w, 2, shade(wall, -25));
    r(fx, fy + T, w, 3, 'rgba(0,0,0,.12)');
    if (!room.top) {
      r(room.doorX * T, fy, T, T, FLOOR_COL[room.style.floor][0]);
      r(room.doorX * T, fy, 2, T, '#6b4a2b'); r(room.doorX * T + T - 2, fy, 2, T, '#6b4a2b');
    }
    if (room.style.glass) { g.strokeStyle = 'rgba(160,215,240,.8)'; g.lineWidth = 3; g.strokeRect(fx - 1.5, fy - 1.5, w + 3, STRIP * T + 3); }
    let px = fx + 10;
    for (const d of room.wallDecor || []) {
      if (px > fx + w - 34) break;
      if (!room.top && px + 30 > room.doorX * T - 4 && px < room.doorX * T + T + 4) px = room.doorX * T + 22;
      if (px > fx + w - 34) break;
      px = drawWallDecor(g, W, d, px, fy, room) + 12;
    }
    const dx = room.doorX * T, dy = room.doorY * T;
    r(dx, dy, T, T, '#7a5532'); r(dx + 2, dy + 1, 12, 14, '#a77a4a'); r(dx + 3, dy + 2, 10, 5, '#b98a5a'); r(dx + 11, dy + 8, 2, 2, '#e8c070');
  }
  r(W.entrance.x * T, W.entrance.y * T, T, T, '#9fc5d8'); r(W.entrance.x * T + 7, W.entrance.y * T, 2, T, '#5a7f92');
  r(W.entrance.x * T - 4, (W.entrance.y - 1) * T + 4, T + 8, 10, '#5d4b3a');
  for (const d of W.decor) drawDecor(g, d);
  for (const d of W.desks) { drawChair(g, d.chair.x * T, d.chair.y * T); if (d.hot) { r(d.x * T + 2, (d.y + 1) * T - 1, 44, 2, '#ffb86b'); } }
  for (const p of W.pois) if (p.pose === 'sit' && p.room && (p.room.kind === 'meeting' || p.room.kind === 'kitchen')) {
    r(p.x * T + 3, p.y * T + 3, 10, 10, p.room.kind === 'meeting' ? '#2f2a38' : '#8a6a48');
    r(p.x * T + 4, p.y * T + 4, 8, 7, p.room.kind === 'meeting' ? '#4a4158' : '#a8824f');
  }
  return cv;
}
function drawWallDecor(g, W, d, x, y, room) {
  const r = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
  switch (d) {
    case 'window': r(x, y + 2, 28, 10, '#6b5a46'); r(x + 2, y + 3, 24, 8, '#a8dcf2'); r(x + 13, y + 3, 2, 8, '#6b5a46'); r(x + 3, y + 4, 6, 2, '#e4f6ff'); W.lights.push({ x: x + 14, y: y + 10, r: 1.6, kind: 'window', room }); return x + 28;
    case 'shelf': r(x, y + 1, 22, 13, '#6b4a2b'); for (let i = 0; i < 6; i++) r(x + 2 + i * 3, y + 3, 2, 4, ['#d8574f', '#4f8fd8', '#e8c84f', '#5ab06a', '#c870c8', '#e88a3f'][(i + x) % 6]); for (let i = 0; i < 5; i++) r(x + 2 + i * 4, y + 9, 3, 4, ['#4f8fd8', '#e8c84f', '#d8574f', '#5ab06a', '#e8e0d0'][(i + x) % 5]); return x + 22;
    case 'board': r(x, y + 2, 26, 11, '#f4f4f0'); r(x, y + 2, 26, 1, '#888'); r(x + 3, y + 5, 10, 1, '#4f8fd8'); r(x + 3, y + 8, 14, 1, '#d8574f'); r(x + 16, y + 4, 5, 4, '#ffc94d'); r(x + 18, y + 9, 5, 3, '#8fe0a8'); return x + 26;
    case 'clock': g.fillStyle = '#f4f0e8'; g.beginPath(); g.arc(x + 6, y + 7, 6, 0, 7); g.fill(); g.strokeStyle = '#5a4a3a'; g.lineWidth = 1; g.stroke(); W.clocks.push({ x: x + 6, y: y + 7 }); return x + 12;
    case 'art': r(x, y + 2, 18, 11, '#c9a24a'); r(x + 2, y + 4, 14, 7, ['#4f8fd8', '#d86f4f', '#7a5ab0'][x % 3]); r(x + 2, y + 8, 14, 3, '#5ab06a'); r(x + 10, y + 5, 3, 3, '#ffe08a'); return x + 18;
    case 'screen': r(x + 20, y + 1, 42, 13, '#1c1c22'); r(x + 22, y + 3, 38, 9, '#2f5f8f'); W.tvs.push({ x: x + 22, y: y + 3, w: 38, h: 9, slides: true }); return x + 62;
    case 'logo': r(x + 40, y + 2, 82, 11, '#2b2535'); return x + 122;
    case 'bigboard':
      r(x, y + 1, 96, 14, '#7a5532'); r(x + 2, y + 2, 92, 11, '#2f5a3f');
      g.fillStyle = '#e8f0e0'; g.font = 'bold 7px sans-serif'; g.textBaseline = 'top'; g.fillText('BUGÜNÜN DERSİ', x + 6, y + 2);
      r(x + 6, y + 10, 30, 1, '#e8f0e0'); r(x + 44, y + 5, 18, 1, '#ffd84d'); r(x + 44, y + 8, 26, 1, '#e8f0e0'); r(x + 74, y + 4, 12, 7, 'rgba(255,255,255,.25)');
      r(x + 30, y + 13, 10, 2, '#d8d0c0');
      return x + 96;
    case 'menu': r(x, y + 1, 16, 13, '#2b2b2b'); for (let i = 0; i < 4; i++) r(x + 2, y + 3 + i * 3, 10 - (i % 2) * 3, 1, '#f4f0e8'); return x + 16;
    case 'mirror': r(x, y + 2, 20, 10, '#b8d0dc'); r(x + 2, y + 3, 6, 2, '#e8f4fa'); return x + 20;
  }
  return x;
}
function drawChair(g, x, y) {
  g.fillStyle = '#2f2a38'; g.fillRect(x + 3, y + 1, 10, 9);
  g.fillStyle = '#433c50'; g.fillRect(x + 4, y + 9, 8, 4);
  g.fillStyle = '#222'; g.fillRect(x + 7, y + 13, 2, 2);
}
function drawDecor(g, d) {
  const x = d.x * T, y = d.y * T, w = (d.w || 1) * T, h = (d.h || 1) * T;
  const r = (a, b, ww, hh, c) => { g.fillStyle = c; g.fillRect(a, b, ww, hh); };
  const shadow = () => r(x + 2, y + h - 3, w - 2, 4, 'rgba(0,0,0,.18)');
  switch (d.t) {
    case 'plant':
      r(x + 4, y + 9, 8, 7, '#a0522d'); r(x + 3, y + 9, 10, 2, '#7a3e22');
      g.fillStyle = '#3f8a4a'; g.beginPath(); g.arc(x + 8, y + 6, 6, 0, 7); g.fill();
      g.fillStyle = '#5fbf6a'; g.beginPath(); g.arc(x + 6, y + 4, 3, 0, 7); g.fill(); g.beginPath(); g.arc(x + 11, y + 6, 2.5, 0, 7); g.fill();
      break;
    case 'cooler': shadow(); r(x + 4, y + 4, 8, 12, '#e8eef2'); r(x + 4, y - 4, 8, 9, '#8fd0f0'); r(x + 5, y - 3, 3, 6, '#c8ecfa'); r(x + 7, y + 8, 3, 2, '#5f9fd0'); break;
    case 'vending': shadow(); r(x + 1, y - 10, 14, 26, '#c84b4b'); r(x + 3, y - 8, 7, 18, '#2b2535'); for (let i = 0; i < 4; i++) r(x + 4, y - 6 + i * 4, 5, 2, ['#ffc94d', '#5ad08a', '#7fb2ff', '#ff8fb0'][i]); r(x + 11, y - 6, 2, 6, '#f4f0e8'); break;
    case 'counter':
      r(x, y, w, h, '#8a6a48'); r(x, y, w, 4, '#c9b08a'); r(x, y + h - 3, w, 3, '#5e4630');
      r(x + T + 2, y - 8, 12, 14, '#2b2b33'); r(x + T + 4, y - 6, 3, 2, '#ff6b6b'); r(x + T + 9, y - 6, 2, 2, '#5ad08a'); r(x + T + 5, y + 1, 6, 4, '#f4f0e8');
      r(x + 5 * T + 1, y + 2, 14, 8, '#b8c4cc'); r(x + 5 * T + 3, y + 3, 10, 6, '#8fa4b0'); r(x + 5 * T + 7, y - 2, 2, 5, '#9aa');
      r(x + 8 * T, y - 6, 14, 10, '#d8d8d8'); r(x + 8 * T + 2, y - 4, 8, 6, '#222');
      r(x + 3 * T + 2, y - 2, 10, 5, '#e8743b'); r(x + 3 * T + 4, y - 4, 6, 3, '#5ab06a');
      break;
    case 'fridge': shadow(); r(x + 1, y - 10, w - 2, h + 8, '#dfe6ec'); r(x + 1, y + 6, w - 2, 1, '#9aa7b2'); r(x + w - 6, y - 4, 2, 6, '#9aa7b2'); r(x + w - 6, y + 10, 2, 8, '#9aa7b2'); r(x + 4, y - 6, 4, 4, '#ffc94d'); r(x + 9, y - 5, 3, 3, '#ff8fb0'); break;
    case 'table': shadow(); g.fillStyle = '#c99a5f'; g.beginPath(); g.ellipse(x + w / 2, y + h / 2 - 2, w / 2 - 2, h / 2 - 4, 0, 0, 7); g.fill();
      g.fillStyle = '#e8e2d6'; g.fillRect(x + 8, y + 8, 5, 4); g.fillRect(x + 19, y + 14, 5, 4); g.fillStyle = '#5ab06a'; g.fillRect(x + 14, y + 10, 4, 4); break;
    case 'rug': r(x + 2, y + 2, w - 4, h - 4, '#8e4f5f'); g.strokeStyle = '#e0b860'; g.lineWidth = 2; g.strokeRect(x + 6, y + 6, w - 12, h - 12); break;
    case 'logorug': r(x, y, w, h, '#3b3347'); g.strokeStyle = '#ffb86b'; g.lineWidth = 2; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
      g.fillStyle = '#ffb86b'; g.font = 'bold 12px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AJAN OFİSİ', x + w / 2, y + h / 2); break;
    case 'sofa': shadow(); r(x, y - 4, w, 10, '#5a6fb0'); r(x, y + 4, w, 10, '#6f86c8'); r(x - 2, y - 2, 4, 16, '#4f619c'); r(x + w - 2, y - 2, 4, 16, '#4f619c');
      for (let i = 1; i < d.w; i++) r(x + i * T, y + 5, 1, 8, '#5a6fb0'); r(x + 4, y + 5, 6, 4, '#e8c84f'); break;
    case 'ctable': shadow(); r(x + 2, y + 3, w - 4, h - 6, '#7a5532'); r(x + 2, y + 3, w - 4, 2, '#9a7046'); r(x + 10, y + 5, 6, 4, '#f4f0e8'); r(x + 26, y + 5, 8, 3, '#d8574f'); break;
    case 'tv': r(x + 2, y + 8, w - 4, 8, '#3a3346'); r(x + 6, y - 6, w - 12, 14, '#111'); break;
    case 'pingpong': shadow(); r(x, y + 2, w, h - 4, '#2f6f9f'); g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 3.5, w - 3, h - 7); r(x + w / 2 - 1, y, 2, h, '#ddd'); break;
    case 'beanbag': g.fillStyle = ['#e8743b', '#3bb0a8'][d.x % 2]; g.beginPath(); g.ellipse(x + 8, y + 9, 7, 6, 0, 0, 7); g.fill(); break;
    case 'arcade': shadow(); r(x + 1, y - 12, 14, 28, '#4b3b8f'); r(x + 3, y - 10, 10, 8, '#111'); r(x + 4, y + 1, 3, 3, '#ff6b6b'); r(x + 9, y + 1, 3, 3, '#5ad08a'); break;
    case 'mtable': shadow(); r(x, y + 2, w, h - 4, '#5c4330'); r(x, y + 2, w, 3, '#7a5a40'); for (let i = 0; i < 4; i++) r(x + 10 + i * 30, y + 14, 8, 6, '#f4f0e8'); r(x + w / 2 - 6, y + 20, 12, 6, '#333'); break;
    case 'reception': shadow(); r(x, y - 2, w, h + 4, '#e8e0d0'); r(x, y + h - 2, w, 4, '#b8ad98'); r(x + 4, y + 2, w - 8, 3, '#ffb86b'); r(x + w - 30, y - 10, 14, 10, '#2b2535'); r(x + w - 28, y - 8, 10, 6, '#5ad08a'); r(x + 10, y - 6, 4, 6, '#5ab06a'); break;
    case 'rack': shadow(); r(x + 1, y - 8, w - 2, h + 6, '#23232b'); for (let j = 0; j < 5; j++) r(x + 3, y - 6 + j * 7, w - 6, 5, '#34343f'); break;
    case 'stalls': for (let i = 0; i < 3; i++) { r(x + i * 32, y, 30, h - 4, '#cfd8dc'); r(x + i * 32 + 4, y + h - 14, 22, 10, '#9fb4bf'); r(x + i * 32 + 22, y + h - 10, 2, 2, '#555'); } break;
    case 'sink': r(x + 1, y + 2, w - 2, h - 6, '#e8eef2'); r(x + 4, y + 6, 8, 6, '#b8d0dc'); break;
    case 'box': shadow(); r(x + 2, y + 2, 12, 11, '#b88a52'); r(x + 2, y + 6, 12, 1, '#8a6436'); r(x + 7, y + 2, 2, 11, '#d8b07a'); break;
    case 'printer': shadow(); r(x + 1, y + 2, 14, 11, '#d8d8d8'); r(x + 3, y + 3, 10, 3, '#888'); r(x + 4, y - 2, 8, 5, '#f8f8f4'); r(x + 11, y + 8, 2, 2, '#5ad08a'); break;
    case 'bin': r(x + 4, y + 5, 8, 10, '#5a6a72'); r(x + 3, y + 4, 10, 2, '#7a8a92'); break;
    case 'stage': r(x, y, w, h, 'rgba(120,60,40,.35)'); r(x, y + h - 2, w, 2, 'rgba(80,40,20,.4)'); break;
    case 'lectern': shadow(); r(x + 6, y - 6, w - 12, 18, '#7a5532'); r(x + 6, y - 6, w - 12, 3, '#9a7046'); r(x + 12, y - 4, 8, 4, '#f4f0e8'); break;
    case 'sdesk': shadow(); r(x + 1, y + 3, w - 2, 9, '#c99a5f'); r(x + 1, y + 3, w - 2, 2, '#ddb57a'); r(x + 1, y + 11, w - 2, 2, '#9a7046');
      for (let i = 0; i < d.w; i += 2) { r(x + i * T + 4, y + 5, 7, 5, '#f6f3ec'); r(x + i * T + 5, y + 6, 5, 1, '#bbb'); } break;
    case 'stool': r(x + 4, y + 6, 8, 7, '#4f6fa0'); r(x + 5, y + 7, 6, 4, '#6a8ac0'); break;
    case 'rug2': r(x + 2, y + 2, w - 4, h - 4, '#3f6a5a'); g.strokeStyle = '#ffd84d'; g.lineWidth = 1.5; g.strokeRect(x + 5, y + 5, w - 10, h - 10); break;
    case 'bookcase': shadow(); r(x + 1, y - 6, w - 2, h + 4, '#6b4a2b');
      for (let j = 0; j < d.h * 2; j++) for (let i = 0; i < 3; i++) r(x + 3 + i * 4, y - 4 + j * 8, 3, 6, ['#d8574f', '#4f8fd8', '#e8c84f', '#5ab06a', '#c870c8'][(i + j) % 5]); break;
  }
}

/* =====================================================================
   AJANLAR
   ===================================================================== */
const HAIR = ['#2b1d14', '#5a3a22', '#c48a3a', '#1a1a1a', '#8a2f2f', '#d9c7a0', '#4b3b6b', '#7a7a7a'];
const SKIN = ['#f2c9a0', '#e0ac7e', '#c68b5e', '#8d5a3b'];
const PANTS = ['#2e3448', '#3a3a3a', '#4a3b2b', '#24384f', '#5a4a6a'];
function look(e) {
  const h = hash(e.id);
  if (e.a && e.a.custom) {
    // config.json'da tanımlı özel ajan: kendi rengi, uzun saç
    const L = e.a.look || {};
    const shirt = L.shirt || `hsl(${h % 360} 55% 55%)`;
    return { shirt, shirtD: shade(shirt.startsWith('#') ? shirt : '#888888', -35), hair: L.hair || HAIR[h % HAIR.length], skin: SKIN[0], pants: '#2e3448', style: 1, glasses: !!L.glasses };
  }
  if (e.kind === 'visitor') return { shirt: '#ff9f43', shirtD: '#d97a22', hair: HAIR[h % HAIR.length], skin: SKIN[(h >> 3) % SKIN.length], pants: '#2e3448', style: 4, glasses: false, badge: true };
  return { shirt: `hsl(${h % 360} 55% 55%)`, shirtD: `hsl(${h % 360} 50% 40%)`, hair: HAIR[h % HAIR.length], skin: SKIN[(h >> 3) % SKIN.length],
    pants: PANTS[(h >> 5) % PANTS.length], style: (h >> 7) % 4, glasses: (h >> 9) % 3 === 0 };
}

function bfs(W, sx, sy, tx, ty) {
  const { gw, gh, walk } = W;
  const ok = (x, y) => x >= 0 && y >= 0 && x < gw && y < gh && (walk[y * gw + x] === W_FLOOR || (x === tx && y === ty));
  const prev = new Int32Array(gw * gh).fill(-1);
  const q = [sy * gw + sx]; prev[q[0]] = q[0];
  for (let h = 0; h < q.length; h++) {
    const c = q[h], x = c % gw, y = (c - x) / gw;
    if (x === tx && y === ty) {
      const path = [];
      for (let k = c; k !== q[0]; k = prev[k]) path.push({ x: k % gw, y: Math.floor(k / gw) });
      return path.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, n = ny * gw + nx;
      if (ok(nx, ny) && prev[n] === -1) { prev[n] = c; q.push(n); }
    }
  }
  return null;
}

function syncEntities() {
  if (!world) return;
  const seen = new Set();
  for (const d of world.desks) {
    if (d.hot) continue;
    const a = data.agents.find((x) => x.id === d.agentId);
    if (!a) continue;
    seen.add(a.id);
    let e = ents.get(a.id);
    if (!e || e.desk !== d) {
      e = { id: a.id, kind: 'agent', a, desk: d, home: d.chair, px: d.chair.x, py: d.chair.y, state: 'seat', dir: 'down', phase: 0, next: performance.now() + rnd(4e3, 40e3) };
      ents.set(a.id, e);
    }
    e.a = a;
  }
  // ofisten verilen oda görevleri: girişten gelen "görev ajanı"
  for (const t of data.tasks) {
    if (t.agentId) continue;
    const id = 'task:' + t.id;
    const running = t.status === 'calisiyor';
    const recent = t.ended && Date.now() - t.ended < 25000;
    let e = ents.get(id);
    if (!e && !running) continue;
    if (!e && running) {
      const desk = world.desks.find((d) => d.hot && d.agentId === 'hot:' + t.roomId);
      if (!desk) continue;
      e = { id, kind: 'visitor', task: t, desk, home: desk.chair, px: world.entrance.x, py: world.entrance.y - 1, state: 'seat', dir: 'up', phase: 0, next: Infinity };
      e.a = visitorAgent(t);
      ents.set(id, e);
      if (!goTo(e, desk.chair.x, desk.chair.y, 'home')) { e.px = desk.chair.x; e.py = desk.chair.y; }
    }
    if (e) { e.task = t; e.a = visitorAgent(t); }
    if (e && !running && !recent && e.state === 'seat' && !e.leaving) { e.leaving = true; goTo(e, world.entrance.x, world.entrance.y, 'exit'); }
    if (e) seen.add(id);
  }
  if (!world.robot) world.robot = { id: 'robot', kind: 'robot', px: world.entrance.x, py: world.entrance.y - 2, state: 'idle', dir: 'up', phase: 0, a: { id: 'robot', title: 'Temizlik robotu', status: 'bosta' } };
  ents.set('robot', world.robot); seen.add('robot');
  for (const [id, e] of [...ents]) if (!seen.has(id) && !(e.kind === 'visitor' && e.state === 'walk')) { if (e.poi) e.poi.taken = null; ents.delete(id); }
}
function visitorAgent(t) {
  const last = [...t.steps].reverse().find((s) => s.k === 'tool');
  const st = t.status === 'calisiyor' ? 'calisiyor' : 'bekliyor';
  return { id: 'task:' + t.id, title: 'Görev ajanı #' + t.id, status: st, roomId: t.roomId, log: { lastTool: last ? last.t.split(' ')[0] : '' }, visitor: true, task: t };
}

function goTo(e, tx, ty, goal) {
  const path = bfs(world, Math.round(e.px), Math.round(e.py), tx, ty);
  if (!path) return false;
  e.path = path; e.state = 'walk'; e.goal = goal;
  return true;
}
function goHome(e) {
  if (e.poi) { e.poi.taken = null; e.poi = null; }
  if (!goTo(e, e.home.x, e.home.y, 'home')) { e.px = e.home.x; e.py = e.home.y; e.state = 'seat'; }
}
function tick(dt, now) {
  let away = 0;
  for (const e of ents.values()) if (e.kind === 'agent' && e.state !== 'seat') away++;
  const maxAway = Math.max(3, Math.round(ents.size * 0.3));
  for (const e of [...ents.values()]) {
    if (e.kind === 'robot') { tickRobot(e, dt); continue; }
    const st = e.a.status;
    if (e.state === 'seat' && e.kind === 'agent') {
      const free = st === 'bosta' || st === 'bekliyor';
      if (free && now > e.next && away < maxAway) {
        let options = world.pois.filter((p) => !p.taken);
        // eğitmenler boş zamanlarının çoğunda kendi odalarında ders anlatır
        if (e.a.custom && Math.random() < 0.65) {
          const teach = options.filter((p) => p.teach && p.room === e.desk.room);
          if (teach.length) options = teach;
        }
        const p = options[Math.floor(Math.random() * options.length)];
        e.next = now + (st === 'bosta' ? rnd(25e3, 80e3) : rnd(70e3, 180e3));
        if (p && goTo(e, p.x, p.y, 'poi')) { p.taken = e.id; e.poi = p; away++; }
      }
    } else if (e.state === 'poi') {
      e.timer -= dt;
      if (e.timer <= 0 || st === 'calisiyor' || st === 'uyuyor') goHome(e);
    } else if (e.state === 'walk') {
      if (e.goal === 'poi' && (st === 'calisiyor' || st === 'uyuyor')) { goHome(e); continue; }
      stepAlong(e, dt, e.kind === 'visitor' ? 4 : 3.4);
      if (!e.path.length) {
        if (e.goal === 'poi') { e.state = 'poi'; e.timer = rnd(9e3, 22e3); e.dir = e.poi.dir || 'down'; }
        else if (e.goal === 'exit') ents.delete(e.id);
        else { e.state = 'seat'; e.dir = 'down'; }
      }
    }
  }
}
function stepAlong(e, dt, speed) {
  let move = dt / 1000 * speed;
  e.phase += dt / 1000 * 8;
  while (move > 0 && e.path.length) {
    const n = e.path[0], dx = n.x - e.px, dy = n.y - e.py, dist = Math.hypot(dx, dy);
    if (Math.abs(dx) > Math.abs(dy)) e.dir = dx > 0 ? 'right' : 'left'; else if (dist > 0.001) e.dir = dy > 0 ? 'down' : 'up';
    if (dist <= move) { e.px = n.x; e.py = n.y; e.path.shift(); move -= dist; }
    else { e.px += dx / dist * move; e.py += dy / dist * move; move = 0; }
  }
}
function tickRobot(e, dt) {
  if (e.state !== 'walk' || !e.path.length) {
    const i = world.corridorTiles[Math.floor(Math.random() * world.corridorTiles.length)];
    const tx = i % world.gw, ty = Math.floor(i / world.gw);
    if (!goTo(e, tx, ty, 'wander')) return;
  }
  stepAlong(e, dt, 1.2);
}

/* ---------- karakter çizimi ---------- */
function drawPerson(g, e, x, y, pose, t) {
  const c = look(e), R = (a, b, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(a), Math.round(b), w, h); };
  const hairDraw = (hx, hy, back) => {
    if (back) { R(hx - 5, hy - 1, 10, 8, c.hair); if (c.style === 1) R(hx - 5, hy + 6, 10, 3, c.hair); return; }
    if (c.style === 4) { R(hx - 6, hy - 2, 12, 3, '#ff9f43'); R(hx - 5, hy - 4, 10, 3, '#ff9f43'); R(hx - 1, hy - 4, 2, 1, '#fff'); return; }   // kask (görev ajanı)
    R(hx - 5, hy - 2, 10, 4, c.hair); R(hx - 6, hy, 1, 5, c.hair); R(hx + 5, hy, 1, 5, c.hair);
    if (c.style === 1) { R(hx - 6, hy + 4, 2, 6, c.hair); R(hx + 4, hy + 4, 2, 6, c.hair); }
    if (c.style === 2) R(hx - 2, hy - 5, 4, 3, c.hair);
    if (c.style === 3) R(hx - 4, hy - 3, 6, 1, shade(c.hair.length === 7 ? c.hair : '#555555', 30));
  };
  const face = (hx, hy, dir, sleep) => {
    const ex = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    if (sleep) { R(hx - 3, hy + 5, 2, 1, '#00000066'); R(hx + 1, hy + 5, 2, 1, '#00000066'); return; }
    const blink = Math.floor((t + hash(e.id) % 3000) / 3200) !== Math.floor((t + 120 + hash(e.id) % 3000) / 3200);
    if (blink) { R(hx - 3 + ex, hy + 6, 1, 1, '#1a1a1a'); R(hx + 2 + ex, hy + 6, 1, 1, '#1a1a1a'); }
    else { R(hx - 3 + ex, hy + 5, 1, 2, '#1a1a1a'); R(hx + 2 + ex, hy + 5, 1, 2, '#1a1a1a'); }
    if (c.glasses) { R(hx - 4 + ex, hy + 4, 3, 1, '#222'); R(hx + 1 + ex, hy + 4, 3, 1, '#222'); R(hx - 1 + ex, hy + 5, 2, 1, '#222'); }
  };
  if (pose === 'robot') {
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, y + 1, 6, 2.5, 0, 0, 7); g.fill();
    g.fillStyle = '#d8dce0'; g.beginPath(); g.ellipse(x, y - 3, 6, 4.5, 0, 0, 7); g.fill();
    g.fillStyle = '#3a3a44'; g.beginPath(); g.ellipse(x, y - 4, 3, 2, 0, 0, 7); g.fill();
    R(x - 1, y - 5, 2, 1, Math.floor(t / 400) % 2 ? '#5ad08a' : '#2a6a40');
    return;
  }
  if (pose === 'seatDesk') {
    const st = e.a.status, sleep = st === 'uyuyor', working = st === 'calisiyor';
    const hy = y - 6 + (sleep ? 6 : 0);
    R(x - 6, y + 2, 12, 10, c.shirt); R(x - 6, y + 2, 12, 2, c.shirtD);
    if (c.badge) R(x + 1, y + 4, 3, 3, '#fff');
    const tap = working && Math.floor(t / 140) % 2;
    const wave = st === 'bekliyor' && Math.floor(t / 900) % 3 === 0;
    R(x - 8, y + 4 - (tap ? 1 : 0), 3, 7, c.shirt);
    if (wave) { R(x + 6, y - 6 + (Math.floor(t / 150) % 2), 3, 9, c.shirt); R(x + 6, y - 8 + (Math.floor(t / 150) % 2), 3, 3, c.skin); }
    else R(x + 5, y + 4 - (tap ? 0 : 1), 3, 7, c.shirt);
    R(x - 5, hy, 10, 9, c.skin);
    hairDraw(x, hy, false);
    face(x, hy, 'down', sleep);
    return;
  }
  const walking = pose === 'walk', sitting = pose === 'sit';
  const step = walking ? Math.sin(e.phase * Math.PI) : 0;
  const bob = walking ? Math.abs(step) : (Math.floor(t / 600 + hash(e.id)) % 2) * 0.5;
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, y + 1, 6, 2.5, 0, 0, 7); g.fill();
  if (sitting) { R(x - 5, y - 4, 4, 4, c.pants); R(x + 1, y - 4, 4, 4, c.pants); }
  else {
    R(x - 4, y - 7 + (step > 0 ? -1 : 0), 3, 7, c.pants); R(x + 1, y - 7 + (step < 0 ? -1 : 0), 3, 7, c.pants);
    R(x - 4, y - 1 + (step > 0 ? -1 : 0), 3, 2, '#1a1a1a'); R(x + 1, y - 1 + (step < 0 ? -1 : 0), 3, 2, '#1a1a1a');
  }
  const by = (sitting ? y - 13 : y - 15) - bob;
  R(x - 5, by, 10, 9, c.shirt); R(x - 5, by, 10, 2, c.shirtD); R(x - 5, by + 8, 10, 1, shade('#333333', 0));
  if (c.badge) R(x + 1, by + 3, 3, 3, '#fff');
  const swing = walking ? step * 2 : 0;
  R(x - 7, by + 1 + swing, 2, 7, c.shirt); R(x + 5, by + 1 - swing, 2, 7, c.shirt);
  R(x - 7, by + 7 + swing, 2, 2, c.skin); R(x + 5, by + 7 - swing, 2, 2, c.skin);
  const say = e.state === 'poi' && e.poi ? e.poi.say : '';
  if (/Kahve|Su |Çay/.test(say) || (e.kind === 'agent' && e.cup)) { R(x + 6, by + 5, 4, 4, '#f4f0e8'); R(x + 6, by + 5, 4, 1, '#6b3f22'); }
  if (/Pinpon/.test(say)) { R(x + 6, by + 3, 4, 4, '#c84b4b'); const bx = x + Math.sin(t / 200) * 20; R(bx, by - 6 - Math.abs(Math.sin(t / 200)) * 6, 2, 2, '#fff'); }
  if (/Telefonda/.test(say)) R(x + 4, by - 6, 2, 5, '#222');
  if (/Kitap/.test(say)) { R(x - 4, by + 3, 8, 5, '#4f8fd8'); R(x - 4, by + 3, 8, 1, '#f4f0e8'); }
  const hy = by - 9;
  R(x - 5, hy, 10, 9, c.skin);
  if (e.dir === 'up') hairDraw(x, hy, true);
  else { hairDraw(x, hy, false); face(x, hy, e.dir, false); }
}
function drawDesk(g, d, a, t) {
  const x = d.x * T, y = d.y * T, R = (p, q, w, h, c) => { g.fillStyle = c; g.fillRect(p, q, w, h); };
  R(x + 2, y + 13, 44, 3, 'rgba(0,0,0,.2)');
  R(x + 1, y - 5, 46, 13, d.hot ? '#b58a5a' : '#a8794c'); R(x + 1, y - 5, 46, 2, '#c08f5e'); R(x + 1, y + 8, 46, 4, '#7d5634');
  R(x + 3, y + 12, 3, 4, '#5e4026'); R(x + 42, y + 12, 3, 4, '#5e4026');
  R(x + 37, y - 8, 4, 4, '#2b2535'); R(x + 29, y - 22, 18, 15, '#2b2535');
  const st = a ? a.status : 'off', sx = x + 31, sy = y - 20;
  if (st === 'calisiyor') {
    R(sx, sy, 14, 11, '#141a22');
    const off = Math.floor(t / 250) % 4, cols = ['#5ad08a', '#7fb2ff', '#ffc94d', '#c88aff'];
    for (let i = 0; i < 4; i++) R(sx + 2 + ((i + off) % 2) * 2, sy + 1 + i * 2.5, 4 + ((i * 3 + off) % 6), 1, cols[(i + off) % 4]);
  } else if (st === 'bekliyor') {
    R(sx, sy, 14, 11, Math.floor(t / 500) % 2 ? '#4a3a18' : '#3a2e14'); R(sx + 6, sy + 2, 2, 5, '#ffc94d'); R(sx + 6, sy + 8, 2, 2, '#ffc94d');
  } else if (st === 'bosta') {
    R(sx, sy, 14, 11, '#1d3050'); const p = (t / 60) % 40; R(sx + Math.abs(20 - p % 40) * .5, sy + 3 + Math.sin(t / 700) * 2, 4, 3, '#7fb2ff');
  } else { R(sx, sy, 14, 11, '#0c0b10'); R(sx + 12, sy + 9, 1, 1, st === 'off' ? '#333' : '#ff6b6b'); }
  R(x + 18, y - 2, 12, 3, '#d8d4e0');
  if (!d.hot) { R(x + 11, y - 3, 5, 5, '#f0ebe0'); R(x + 16, y - 2, 1, 3, '#f0ebe0'); R(x + 2, y - 3, 8, 6, '#f6f3ec'); R(x + 3, y - 2, 6, 1, '#bbb'); R(x + 3, y, 5, 1, '#bbb'); }
  else { R(x + 3, y - 3, 10, 4, '#ffb86b'); }
}

/* =====================================================================
   KAMERA, ÇİZİM DÖNGÜSÜ, SEÇİM
   ===================================================================== */
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const mini = document.getElementById('mini'), mctx = mini.getContext('2d');
const cam = { x: 0, y: 0, z: 1, fitted: false, fly: null, follow: null };
let hover = null, lastT = performance.now();
const lightCv = document.createElement('canvas'), lctx = lightCv.getContext('2d');

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr);
  lightCv.width = Math.ceil(cv.clientWidth / 2); lightCv.height = Math.ceil(cv.clientHeight / 2);
}
function fitView(animate) {
  if (!world) return;
  const ww = world.bw + 4, wh = world.bh + 4;
  const z = Math.min((cv.clientWidth - 30) / (ww * T), (cv.clientHeight - 30) / (wh * T));
  const x = (world.bx - 2) * T - (cv.clientWidth / z - ww * T) / 2, y = (world.by - 2) * T - (cv.clientHeight / z - wh * T) / 2;
  cam.follow = null;
  if (animate) flyTo(x + cv.clientWidth / z / 2, y + cv.clientHeight / z / 2, z); else Object.assign(cam, { x, y, z });
}
// Sağ panel açıkken hedef, panelin solundaki görünür alanın ortasına gelsin.
const panelW = () => (sel && cv.clientWidth > 760 ? Math.min(540, cv.clientWidth) : 0);
function flyTo(wx, wy, z) {
  z = Math.max(0.3, Math.min(5, z || cam.z));
  const visW = cv.clientWidth - panelW();
  cam.fly = { t0: performance.now(), dur: 650, from: { x: cam.x, y: cam.y, z: cam.z }, to: { x: wx - visW / z / 2, y: wy - cv.clientHeight / z / 2, z } };
}
function flyToEnt(e, z) { const f = entFeet(e); flyTo(f.x, f.y - 10, z || Math.max(cam.z, 2.2)); }
function flyToRoom(room) {
  const visW = cv.clientWidth - panelW();
  const z = Math.min(3, Math.min((visW - 60) / (room.w * T), (cv.clientHeight - 80) / ((STRIP + 1) * T)));
  flyTo((room.x + room.w / 2) * T, (room.y + STRIP / 2) * T, z);
}
function zoomAt(f, sx, sy) {
  cam.fly = null;
  const wx = cam.x + sx / cam.z, wy = cam.y + sy / cam.z;
  cam.z = Math.max(0.3, Math.min(5, cam.z * f));
  cam.x = wx - sx / cam.z; cam.y = wy - sy / cam.z;
}
const toWorld = (sx, sy) => ({ x: cam.x + sx / cam.z, y: cam.y + sy / cam.z });
function entFeet(e) {
  if (e.state === 'seat' && e.kind !== 'robot') return { x: e.home.x * T + 8, y: e.home.y * T + 1 };
  const sit = e.state === 'poi' && e.poi && e.poi.pose === 'sit';
  return { x: e.px * T + 8, y: e.py * T + (sit ? 10 : 14) };
}
function roomOfEnt(e) {
  const f = entFeet(e), tx = Math.floor(f.x / T), ty = Math.floor((f.y - 2) / T);
  const i = world.roomAt[ty * world.gw + tx];
  return i >= 0 ? world.rooms[i] : null;
}

// gün ışığı: 0 gündüz, 1 tam gece
function darkness() {
  if (settings.night === 'day') return 0;
  if (settings.night === 'night') return 1;
  const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
  if (h >= 7.5 && h < 17.5) return 0;
  if (h >= 17.5 && h < 20) return (h - 17.5) / 2.5;
  if (h >= 20 || h < 6) return 1;
  return (7.5 - h) / 1.5;
}

function frame(now) {
  const dt = Math.min(100, now - lastT); lastT = now;
  if (world) tick(dt, now);
  if (cam.fly) {
    const k = Math.min(1, (now - cam.fly.t0) / cam.fly.dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const { from, to } = cam.fly;
    // yakınlaştırmayı ekran merkezine göre enterpole et
    const cx0 = from.x + cv.clientWidth / from.z / 2, cy0 = from.y + cv.clientHeight / from.z / 2;
    const cx1 = to.x + cv.clientWidth / to.z / 2, cy1 = to.y + cv.clientHeight / to.z / 2;
    cam.z = from.z + (to.z - from.z) * e;
    cam.x = cx0 + (cx1 - cx0) * e - cv.clientWidth / cam.z / 2;
    cam.y = cy0 + (cy1 - cy0) * e - cv.clientHeight / cam.z / 2;
    if (k >= 1) cam.fly = null;
  } else if (cam.follow) {
    const e = ents.get(cam.follow);
    if (!e) cam.follow = null;
    else { const f = entFeet(e); cam.x += (f.x - cv.clientWidth / cam.z / 2 - cam.x) * 0.08; cam.y += (f.y - 10 - cv.clientHeight / cam.z / 2 - cam.y) * 0.08; }
  }
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#5b8f4a'; ctx.fillRect(0, 0, cv.width, cv.height);   // bahçe rengiyle aynı: harita kenarında dikiş görünmesin
  if (!world) { requestAnimationFrame(frame); return; }
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(cam.z * dpr, 0, 0, cam.z * dpr, -cam.x * cam.z * dpr, -cam.y * cam.z * dpr);
  ctx.drawImage(world.staticCanvas, 0, 0);
  drawDynamicDecor(now);

  // oda vurguları: seçili, üzerine gelinen, senden yanıt bekleyen
  for (const room of world.rooms) {
    const waiting = room.kind === 'office' && room.agents.some((a) => a.status === 'bekliyor');
    const selected = sel && sel.roomIdx === room.idx, hovered = hover && hover.roomIdx === room.idx && !hover.ent;
    if (!selected && !hovered && !waiting) continue;
    ctx.lineWidth = Math.max(2, 3 / cam.z);
    ctx.strokeStyle = selected ? '#ffb86b' : hovered ? 'rgba(255,184,107,.6)' : `rgba(255,201,77,${0.35 + 0.35 * Math.sin(now / 300)})`;
    ctx.strokeRect(room.x * T - 1, room.y * T - 1, room.w * T + 2, STRIP * T + 2);
  }
  // açık kapılar
  for (const d of world.doors) {
    let near = false;
    for (const e of ents.values()) if (e.state === 'walk' && Math.abs(e.px - d.x) < 0.9 && Math.abs(e.py - d.y) < 1.2) { near = true; break; }
    if (near) { ctx.fillStyle = '#5e4630'; ctx.fillRect(d.x * T, d.y * T, T, T); ctx.fillStyle = '#a77a4a'; ctx.fillRect(d.x * T, d.y * T, 3, T); }
  }

  const items = [];
  for (const d of world.desks) {
    const occ = d.hot ? [...ents.values()].find((e) => e.kind === 'visitor' && e.desk === d && e.state === 'seat') : ents.get(d.agentId);
    items.push({ y: d.y * T + 12, draw: () => drawDesk(ctx, d, occ && (d.hot || occ.state === 'seat' || occ.a.status !== 'uyuyor') ? occ.a : null, now) });
  }
  for (const e of ents.values()) {
    const f = entFeet(e);
    items.push({ y: e.state === 'seat' && e.kind !== 'robot' ? f.y : f.y + 2, draw: () => {
      const dim = filter && e.kind !== 'robot' && e.a.status !== filter;
      if (dim) ctx.globalAlpha = 0.25;
      if (sel && (sel.agentId === e.id || sel.entId === e.id)) {
        ctx.strokeStyle = '#ffb86b'; ctx.lineWidth = 1.5 + Math.sin(now / 200) * 0.5;
        ctx.beginPath(); ctx.ellipse(f.x, e.state === 'seat' ? f.y + 8 : f.y + 1, 10, 4.5, 0, 0, 7); ctx.stroke();
      }
      if (e.kind === 'robot') drawPerson(ctx, e, f.x, f.y, 'robot', now);
      else if (e.state === 'seat') drawPerson(ctx, e, f.x, f.y, 'seatDesk', now);
      else drawPerson(ctx, e, f.x, f.y, e.state === 'walk' ? 'walk' : (e.poi && e.poi.pose === 'sit' ? 'sit' : 'stand'), now);
      ctx.globalAlpha = 1;
    } });
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();

  // gece ışıklandırması
  const dark = darkness();
  if (dark > 0.02) drawLighting(dark, now, dpr);

  // ekran uzayı yazılar
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawLabels(now);
  drawMinimap();
  requestAnimationFrame(frame);
}

function drawDynamicDecor(now) {
  // gerçek saati gösteren duvar saatleri
  const d = new Date(), hA = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, mA = d.getMinutes() / 60 * Math.PI * 2;
  ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.2;
  for (const c of world.clocks) {
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + Math.sin(hA) * 3, c.y - Math.cos(hA) * 3);
    ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + Math.sin(mA) * 4.5, c.y - Math.cos(mA) * 4.5); ctx.stroke();
  }
  // kahve makinesi buharı
  for (const c of world.coffee) for (let i = 0; i < 3; i++) {
    const k = ((now / 1200 + i / 3) % 1);
    ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
    ctx.fillRect(c.x - 2 + Math.sin(k * 6 + i) * 2, c.y - k * 10, 2, 2);
  }
  // TV ve toplantı ekranı
  for (const tv of world.tvs) {
    if (tv.slides) {
      const s = Math.floor(now / 4000) % 3;
      ctx.fillStyle = ['#2f5f8f', '#3f7a4f', '#7a4f8f'][s]; ctx.fillRect(tv.x, tv.y, tv.w, tv.h);
      ctx.fillStyle = '#e8f0ff'; ctx.fillRect(tv.x + 3, tv.y + 2, 14, 2);
      for (let i = 0; i < 3; i++) ctx.fillRect(tv.x + 3, tv.y + 5 + i * 1.5, 8 + ((i + s) * 5) % 20, 0.8);
      if (s === 1) for (let i = 0; i < 5; i++) { ctx.fillStyle = '#ffc94d'; ctx.fillRect(tv.x + 22 + i * 3, tv.y + 8 - i, 2, 1 + i); }
    } else {
      const k = Math.floor(now / 300);
      ctx.fillStyle = ['#2a5a8a', '#2a6a5a', '#5a3a7a', '#2a5a8a'][k % 4]; ctx.fillRect(tv.x, tv.y, tv.w, 10);
      ctx.fillStyle = '#5ab06a'; ctx.fillRect(tv.x, tv.y + 6, tv.w, 4);
      ctx.fillStyle = '#fff'; ctx.fillRect(tv.x + (k * 3) % tv.w, tv.y + 5, 2, 2);
    }
  }
  // sunucu ışıkları
  for (const r of world.racks) for (let j = 0; j < 5; j++) for (let k = 0; k < 3; k++) {
    const on = (Math.floor(now / (300 + j * 70 + k * 50)) + j + k) % 3;
    ctx.fillStyle = on ? (k === 0 ? '#5ad08a' : k === 1 ? '#7fb2ff' : '#ffc94d') : '#1a1a20';
    ctx.fillRect(r.x * T + 5 + k * 6, r.y * T - 5 + j * 7, 2, 2);
  }
}

function drawLighting(dark, now, dpr) {
  const L = lctx, s = 0.5;
  L.setTransform(1, 0, 0, 1, 0, 0);
  L.globalCompositeOperation = 'source-over';
  L.clearRect(0, 0, lightCv.width, lightCv.height);
  L.fillStyle = `rgba(12,16,42,${0.62 * dark})`;
  L.fillRect(0, 0, lightCv.width, lightCv.height);
  L.globalCompositeOperation = 'destination-out';
  const hole = (wx, wy, rad, strength) => {
    const sx = (wx - cam.x) * cam.z * s, sy = (wy - cam.y) * cam.z * s, rr = rad * T * cam.z * s;
    if (sx < -rr || sy < -rr || sx > lightCv.width + rr || sy > lightCv.height + rr) return;
    const gr = L.createRadialGradient(sx, sy, 0, sx, sy, rr);
    gr.addColorStop(0, `rgba(0,0,0,${strength})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    L.fillStyle = gr; L.beginPath(); L.arc(sx, sy, rr, 0, 7); L.fill();
  };
  // içinde uyanık biri olan odalar aydınlık; boş odalar karanlık
  const lit = new Set();
  for (const e of ents.values()) {
    if (e.kind === 'robot') continue;
    if (e.state === 'seat' && e.a.status === 'uyuyor') continue;
    const r = roomOfEnt(e); if (r) lit.add(r);
  }
  for (const l of world.lights) {
    if (l.kind === 'corr') hole(l.x, l.y, l.r, 0.75);
    else if (l.kind === 'room' && (lit.has(l.room) || l.room.kind === 'lobby' || l.room.kind === 'server')) hole(l.x, l.y, l.r, 0.9);
  }
  for (const d of world.desks) {
    const e = d.hot ? null : ents.get(d.agentId);
    const awake = d.hot ? [...ents.values()].some((v) => v.kind === 'visitor' && v.desk === d && v.state === 'seat') : e && e.a.status !== 'uyuyor';
    if (awake) hole(d.x * T + 38, d.y * T - 12, 2.2, 0.85);
  }
  for (const e of ents.values()) if (e.state === 'walk' || e.state === 'poi') { const f = entFeet(e); hole(f.x, f.y - 8, 1.6, 0.5); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lightCv, 0, 0, cv.clientWidth, cv.clientHeight);
  ctx.imageSmoothingEnabled = false;
  // monitörlerin sıcak parıltısı
  ctx.globalCompositeOperation = 'lighter';
  for (const d of world.desks) {
    const e = d.hot ? null : ents.get(d.agentId);
    if (!e || e.a.status === 'uyuyor') continue;
    const sx = (d.x * T + 38 - cam.x) * cam.z, sy = (d.y * T - 14 - cam.y) * cam.z, rr = 22 * cam.z;
    const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
    const col = STATUS[e.a.status].color;
    gr.addColorStop(0, hexA(col, 0.22 * dark)); gr.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

function drawLabels(now) {
  const S = (wx, wy) => ({ x: (wx - cam.x) * cam.z, y: (wy - cam.y) * cam.z });
  const fs = Math.max(10, Math.min(15, 11 * cam.z));
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  // oda tabelaları + durum noktaları
  for (const room of world.rooms) {
    // tabela duvarın üst kenarında: ilk sıradaki ajanların konuşma balonlarıyla çakışmasın
    const p = S((room.x + room.w / 2) * T, room.y * T - 7);
    if (p.x < -200 || p.y < -40 || p.x > cv.clientWidth + 200 || p.y > cv.clientHeight + 40) continue;
    ctx.font = `600 ${fs}px "Pixelify Sans", monospace`;
    const label = room.kind === 'lobby' ? 'Resepsiyon' : room.name;
    const counts = { calisiyor: 0, bekliyor: 0 };
    if (room.kind === 'office') for (const a of room.agents) if (counts[a.status] !== undefined) counts[a.status]++;
    const dots = (counts.calisiyor ? 1 : 0) + (counts.bekliyor ? 1 : 0);
    const maxW = room.w * T * cam.z - 10 - dots * (fs + 12);
    let text = label;
    while (ctx.measureText(text).width > maxW && text.length > 3) text = text.slice(0, -2);
    if (text !== label) text = text.slice(0, -1) + '…';
    const tw = ctx.measureText(text).width + 14 + dots * (fs + 10);
    if (maxW < 16) continue;
    const office = room.kind === 'office';
    const x0 = p.x - tw / 2, h = fs * 1.55;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x0 + 2, p.y - h / 2 + 2, tw, h);
    ctx.fillStyle = office ? '#efe2c2' : '#2b2535'; ctx.fillRect(x0, p.y - h / 2, tw, h);
    ctx.strokeStyle = office ? '#6b4a2b' : '#ffb86b'; ctx.lineWidth = 1.5; ctx.strokeRect(x0 + .5, p.y - h / 2 + .5, tw - 1, h - 1);
    ctx.fillStyle = office ? '#3a2a18' : '#ffb86b'; ctx.textAlign = 'left';
    ctx.fillText(text, x0 + 7, p.y + 1);
    let dx = x0 + 7 + ctx.measureText(text).width + 6;
    ctx.font = `600 ${fs * .85}px Inter, sans-serif`;
    for (const k of ['calisiyor', 'bekliyor']) {
      if (!counts[k]) continue;
      ctx.fillStyle = STATUS[k].color; ctx.beginPath(); ctx.arc(dx + fs * .35, p.y, fs * .38, 0, 7); ctx.fill();
      ctx.fillStyle = office ? '#3a2a18' : '#fff'; ctx.fillText(String(counts[k]), dx + fs * .8, p.y + 1);
      dx += fs + 8;
    }
    ctx.textAlign = 'center';
  }
  // isim etiketleri ve konuşma balonları
  const showNames = settings.names === 'always' || (settings.names === 'auto' && cam.z >= 1.7);
  const bfs2 = Math.max(10, Math.min(14, 10 * cam.z));
  for (const e of ents.values()) {
    if (e.kind === 'robot') continue;
    if (filter && e.a.status !== filter) continue;
    const st = e.a.status, f = entFeet(e);
    const p0 = S(f.x, f.y);
    if (p0.x < -100 || p0.y < -60 || p0.x > cv.clientWidth + 100 || p0.y > cv.clientHeight + 80) continue;
    if (showNames || (sel && sel.agentId === e.id) || (hover && hover.ent === e)) {
      const full = e.a.short || e.a.title;
      const name = full.length > 22 ? full.slice(0, 21) + '…' : full;
      ctx.font = `500 ${Math.max(9, Math.min(12, 6.5 * cam.z))}px Inter, sans-serif`;
      const ny = e.state === 'seat' ? f.y + 22 : f.y + 9;
      const p = S(f.x, ny), tw = ctx.measureText(name).width + 8;
      ctx.fillStyle = 'rgba(20,17,26,.78)'; ctx.fillRect(p.x - tw / 2, p.y - 7, tw, 14);
      ctx.fillStyle = e.kind === 'visitor' ? '#ffb86b' : '#f1ebe0'; ctx.fillText(name, p.x, p.y + 0.5);
    }
    let text = null, bg = '#fff';
    if (e.kind === 'visitor' && st === 'bekliyor') { text = 'Bitti ✓'; bg = '#5ad08a'; }
    else if (st === 'bekliyor') { text = e.state === 'seat' ? 'Sıra sende!' : '!'; bg = '#ffc94d'; }
    else if (e.state === 'poi') { text = e.poi.say; bg = '#f4eadb'; }
    else if (e.state === 'seat' && st === 'calisiyor') { text = toolVerb(e.a.log && e.a.log.lastTool); bg = '#5ad08a'; }
    else if (e.state === 'walk' && e.kind === 'visitor' && st === 'calisiyor') { text = 'Göreve gidiyor'; bg = '#ffb86b'; }
    else if (e.state === 'seat' && st === 'uyuyor') { if (cam.z < 1.2) continue; text = 'z z'; bg = null; }
    if (!text) continue;
    // uzaktan bakarken balonlar kısa simgeye dönüşür; tabelaları kapatmasın
    if (cam.z < 1.3 && bg) text = st === 'bekliyor' ? '!' : e.kind === 'visitor' ? (st === 'calisiyor' ? '⚙' : '✓') : e.state === 'poi' ? '☕' : '⚡';
    ctx.font = `${bfs2}px "Pixelify Sans", monospace`;
    const top = e.state === 'seat' ? f.y - 20 : f.y - 36;
    const p = S(f.x, top);
    const bounce = st === 'bekliyor' ? Math.round(Math.sin(now / 160)) * 2 : 0;
    const tw = ctx.measureText(text).width + 12, th = bfs2 + 7;
    if (bg) {
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(p.x - tw / 2 + 2, p.y - th + bounce + 2, tw, th);
      ctx.fillStyle = bg; ctx.fillRect(p.x - tw / 2, p.y - th + bounce, tw, th);
      ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5; ctx.strokeRect(p.x - tw / 2, p.y - th + bounce, tw, th);
      ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(p.x - 4, p.y + bounce - 1); ctx.lineTo(p.x + 4, p.y + bounce - 1); ctx.lineTo(p.x, p.y + bounce + 4); ctx.fill();
      ctx.fillStyle = '#222';
    } else ctx.fillStyle = `rgba(230,224,240,${0.5 + 0.5 * Math.sin(now / 400)})`;
    ctx.fillText(text, p.x, p.y - th / 2 + bounce + 1);
  }
}

function drawMinimap() {
  if (!world || !mini.offsetParent) return;
  const dpr = window.devicePixelRatio || 1;
  const w = world.miniCanvas.width, h = world.miniCanvas.height;
  if (mini.width !== w * dpr) { mini.width = w * dpr; mini.height = h * dpr; mini.style.width = w + 'px'; mini.style.height = h + 'px'; }
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mctx.drawImage(world.miniCanvas, 0, 0);
  const s = w / (world.gw * T);
  const dark = darkness();
  if (dark > 0.02) { mctx.fillStyle = `rgba(12,16,42,${0.5 * dark})`; mctx.fillRect(0, 0, w, h); }
  for (const e of ents.values()) {
    if (e.kind === 'robot') continue;
    const f = entFeet(e);
    mctx.fillStyle = e.kind === 'visitor' ? '#ff9f43' : STATUS[e.a.status].color;
    const r = e.a.status === 'bekliyor' ? 2.4 + Math.sin(performance.now() / 200) * .6 : 1.6;
    mctx.beginPath(); mctx.arc(f.x * s, f.y * s, r, 0, 7); mctx.fill();
  }
  mctx.strokeStyle = '#ffb86b'; mctx.lineWidth = 1.5;
  mctx.strokeRect(cam.x * s, cam.y * s, cv.clientWidth / cam.z * s, cv.clientHeight / cam.z * s);
}

function pick(sx, sy) {
  if (!world) return null;
  const w = toWorld(sx, sy);
  let best = null, bd = 1e9;
  for (const e of ents.values()) {
    const f = entFeet(e);
    const seat = e.state === 'seat' && e.kind !== 'robot';
    const top = seat ? f.y - 10 : f.y - 26;
    if (w.x > f.x - 9 && w.x < f.x + 9 && w.y > top && w.y < f.y + (seat ? 14 : 3)) {
      const d = Math.abs(w.y - f.y); if (d < bd) { bd = d; best = e; }
    }
  }
  const tx = Math.floor(w.x / T), ty = Math.floor(w.y / T);
  const roomIdx = tx >= 0 && ty >= 0 && tx < world.gw && ty < world.gh ? world.roomAt[ty * world.gw + tx] : -1;
  return { ent: best, roomIdx };
}

// ---------- girdi ----------
(() => {
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    const rect = cv.getBoundingClientRect(), sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; cam.fly = null; cam.follow = null; }
      if (drag.moved) { cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; cv.classList.add('drag'); }
      return;
    }
    hover = pick(sx, sy);
    if (window.onWorldHover) window.onWorldHover(hover, sx, sy);
  });
  cv.addEventListener('pointerup', (e) => {
    cv.classList.remove('drag');
    const d = drag; drag = null;
    if (!d || d.moved) { saveCam(); return; }
    const rect = cv.getBoundingClientRect();
    if (window.onWorldClick) window.onWorldClick(pick(e.clientX - rect.left, e.clientY - rect.top));
  });
  cv.addEventListener('pointerleave', () => { hover = null; if (window.onWorldHover) window.onWorldHover(null); });
  cv.addEventListener('dblclick', (e) => { const rect = cv.getBoundingClientRect(); const h = pick(e.clientX - rect.left, e.clientY - rect.top); if (h && h.ent) { cam.follow = h.ent.id; } });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const rect = cv.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left, e.clientY - rect.top); saveCam(); }, { passive: false });
  let mdrag = false;
  const miniMove = (e) => {
    const rect = mini.getBoundingClientRect(), s = (world.gw * T) / rect.width;
    const wx = (e.clientX - rect.left) * s, wy = (e.clientY - rect.top) * s;
    cam.fly = null; cam.follow = null;
    cam.x = wx - cv.clientWidth / cam.z / 2; cam.y = wy - cv.clientHeight / cam.z / 2;
  };
  mini.addEventListener('pointerdown', (e) => { mdrag = true; mini.setPointerCapture(e.pointerId); miniMove(e); });
  mini.addEventListener('pointermove', (e) => { if (mdrag) miniMove(e); });
  mini.addEventListener('pointerup', () => { mdrag = false; saveCam(); });
})();
let camTimer = null;
function saveCam() { clearTimeout(camTimer); camTimer = setTimeout(() => { try { localStorage.setItem('cam', JSON.stringify({ x: cam.x, y: cam.y, z: cam.z, sig: world && world.sig })); } catch {} }, 400); }
