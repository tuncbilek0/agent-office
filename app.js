/* Ajan Ofisi — arayüz: yan panel, ajan paneli, komut paleti, bildirimler, rapor. */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
function ago(t) {
  if (!t) return '—';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'az önce';
  if (m < 60) return m + ' dk önce';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' sa önce';
  const d = Math.round(h / 24);
  return d === 1 ? 'dün' : d + ' gün önce';
}
const fmtTime = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const firstPara = (s) => (s || '').split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !p.startsWith('#') && !p.startsWith('|')) || '';
const plain = (s) => String(s || '').replace(/\*\*|`|#+ /g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
function setHtml(el, html) { if (el && el._html !== html) { el._html = html; el.innerHTML = html; } }

// ---------- markdown ----------
function mdInline(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}
function mdRender(src) {
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  let out = '', para = [], list = null, code = null, table = [];
  const flushPara = () => { if (para.length) out += `<p>${para.map(mdInline).join('<br>')}</p>`; para = []; };
  const flushList = () => { if (list) out += `<${list.t}>${list.items.map((i) => `<li>${mdInline(i)}</li>`).join('')}</${list.t}>`; list = null; };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((r) => !/^\|?\s*:?-{2,}/.test(r)).map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
    out += `<table>${rows.map((r, i) => `<tr>${r.map((c) => i ? `<td>${mdInline(c)}</td>` : `<th>${mdInline(c)}</th>`).join('')}</tr>`).join('')}</table>`;
    table = [];
  };
  for (const ln of lines) {
    if (code) { if (/^```/.test(ln)) { out += `<pre><code>${esc(code.join('\n'))}</code></pre>`; code = null; } else code.push(ln); continue; }
    if (/^```/.test(ln)) { flushPara(); flushList(); flushTable(); code = []; continue; }
    if (/^\s*\|/.test(ln)) { flushPara(); flushList(); table.push(ln.trim()); continue; } else flushTable();
    const h = /^#{1,4}\s+(.*)$/.exec(ln);
    if (h) { flushPara(); flushList(); out += `<h4>${mdInline(h[1])}</h4>`; continue; }
    const ul = /^\s*[-*•]\s+(.*)$/.exec(ln), ol = /^\s*\d+[.)]\s+(.*)$/.exec(ln);
    if (ul || ol) {
      flushPara();
      const t = ul ? 'ul' : 'ol';
      if (!list || list.t !== t) { flushList(); list = { t, items: [] }; }
      list.items.push((ul || ol)[1]); continue;
    }
    if (!ln.trim()) { flushPara(); flushList(); continue; }
    if (list && /^\s{2,}/.test(ln)) { list.items[list.items.length - 1] += ' ' + ln.trim(); continue; }
    flushList(); para.push(ln);
  }
  if (code) out += `<pre><code>${esc(code.join('\n'))}</code></pre>`;
  flushPara(); flushList(); flushTable();
  return out;
}

// ---------- durum ----------
let onlyActive = store.get('onlyActive', true);
let sideTab = store.get('sideTab', 'inbox');
let dTab = 'ozet';
let feedSeen = store.get('feedSeen', 0);
let lastEventId = store.get('lastEventId', null);
const prevVisit = store.get('lastVisit', 0);
let firstLoad = true, projQuery = '';
const TASK_STATUS = { calisiyor: ['Çalışıyor', 'var(--work)'], bitti: ['Bitti', 'var(--idle)'], hata: ['Hata', 'var(--err)'], durduruldu: ['Durduruldu', 'var(--sleep)'] };
const EVENT_KIND = {
  start: { icon: '⚡', color: '#5ad08a', verb: 'çalışmaya başladı' },
  done: { icon: '✋', color: '#ffc94d', verb: 'işini bitirdi · sıra sende' },
  'task-start': { icon: '📨', color: '#ff9f43', verb: 'ofisten görev aldı' },
  'task-done': { icon: '✅', color: '#7fb2ff', verb: 'ofis görevini bitirdi' },
  'task-fail': { icon: '⚠️', color: '#ff6b6b', verb: 'görevi tamamlayamadı' },
};
// dar pencerede yan panel haritayı örtmesin diye kapalı başlar
if (!settings.side || window.innerWidth < 860) document.body.classList.add('noside');

// ---------- veri ----------
function visibleRooms() {
  if (!onlyActive) return data.rooms;
  return data.rooms.filter((r) => r.custom || data.agents.some((a) => a.roomId === r.id && (Date.now() - a.lastActivity < 3 * 864e5 || a.status === 'calisiyor'))
    || data.tasks.some((t) => t.roomId === r.id && t.status === 'calisiyor'));
}
function rebuildIfNeeded() {
  const rooms = visibleRooms();
  const agents = data.agents.filter((a) => rooms.some((r) => r.id === a.roomId));
  const sig = JSON.stringify([rooms.map((r) => r.id + (r.dir ? '+' : '')), agents.map((a) => a.id), !!settings.privacy]);
  if (world && world.sig === sig) return;
  const first = !world;
  for (const e of ents.values()) if (e.poi) e.poi.taken = null;
  ents.clear();
  world = buildWorld(rooms, agents);
  world.sig = sig;
  const saved = store.get('cam', null);
  if (first && saved && saved.sig === sig) Object.assign(cam, { x: saved.x, y: saved.y, z: saved.z });
  else if (first || !cam.fitted) fitView(!first);
  cam.fitted = true;
  if (sel && sel.agentId) { const r = worldRoomOf(sel.roomId); sel.roomIdx = r ? r.idx : -1; }
}
const worldRoomOf = (projectId) => world && world.rooms.find((r) => r.project && r.project.id === projectId);
function ensureVisible(roomId) {
  if (worldRoomOf(roomId)) return true;
  if (onlyActive) { onlyActive = false; store.set('onlyActive', false); cam.fitted = true; rebuildIfNeeded(); syncEntities(); toast({ icon: '🏢', title: 'Tüm odalar gösteriliyor', text: 'Bu proje son 3 günde aktif değildi.' }); }
  return !!worldRoomOf(roomId);
}

// ---------- gizli mod ----------
// Story / ekran paylaşımı için: ajan ve proje adları takma adlara dönüşür, metinler arayüzde bulanıklaşır.
let rawData = null;
const ALIASES = ['Atlas', 'Nova', 'Orion', 'Luna', 'Mira', 'Kaan', 'Deniz', 'Ege', 'Ada', 'Rüzgar', 'Poyraz', 'Lara', 'Arya', 'Toprak', 'Defne',
  'Bora', 'Ela', 'Mavi', 'Çınar', 'Yaz', 'Pars', 'Su', 'Alp', 'Nehir', 'Kuzey', 'Aras', 'Masal', 'Ilgaz', 'Duru', 'Tuna', 'Ece', 'Sarp', 'İnci', 'Umut', 'Bulut', 'Lale', 'Ata', 'Selin', 'Doruk', 'Nil',
  'Kartal', 'Yağmur', 'Işık', 'Efe', 'Rana', 'Tan', 'Sema', 'Kaya', 'Dila', 'Oğuz', 'Peri', 'Aslan', 'Nazlı', 'Fırtına', 'Ayaz', 'Gece', 'Yıldız', 'Şimşek', 'Ilık', 'Kumsal'];
function maskData(src) {
  const d = JSON.parse(JSON.stringify(src));
  const agentName = new Map(), roomAlias = new Map();
  [...d.agents].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id)).forEach((a, i) => {
    agentName.set(a.id, 'Ajan ' + (ALIASES[i] || i + 1));
  });
  [...d.rooms].sort((a, b) => a.id.localeCompare(b.id)).forEach((r, i) => {
    roomAlias.set(r.id, r.id === 'bu-bilgisayar' ? r.name : 'Proje ' + (i < 26 ? String.fromCharCode(65 + i) : i + 1));
  });
  for (const a of d.agents) {
    a.title = agentName.get(a.id); a.short = ''; a.cwd = '•••';
    a.artifacts = a.artifacts.map((x, i) => ({ url: x.url, title: 'Yayınlanan sayfa ' + (i + 1) }));
  }
  for (const r of d.rooms) {
    r.name = roomAlias.get(r.id);
    if (r.dir) r.dir = '•••\\' + r.name;
    if (r.git) r.git = Object.assign({}, r.git, { branch: '•••' });
  }
  for (const e of d.events || []) { if (e.agentId && agentName.has(e.agentId)) e.title = agentName.get(e.agentId); if (roomAlias.has(e.roomId)) e.room = roomAlias.get(e.roomId); }
  for (const t of d.tasks) { if (t.agentId && agentName.has(t.agentId)) t.title = agentName.get(t.agentId); if (roomAlias.has(t.roomId)) t.room = roomAlias.get(t.roomId); }
  return d;
}
function applyPrivacy() {
  if (!rawData) return;
  data = settings.privacy ? maskData(rawData) : rawData;
  document.body.classList.toggle('privacy', !!settings.privacy);
  $('privBtn').classList.toggle('on', !!settings.privacy);
  $('privBtn').title = settings.privacy ? 'Gizli mod açık: isimleri göster (H)' : 'İsimleri gizle (H)';
}
function togglePrivacy() {
  settings.privacy = !settings.privacy; saveSettings();
  applyPrivacy();
  rebuildIfNeeded(); syncEntities(); renderAll(); renderDrawer(true);
  toast({ icon: settings.privacy ? '🙈' : '👀', title: settings.privacy ? 'Gizli mod açık' : 'Gizli mod kapalı', text: settings.privacy ? 'İsimler takma adlarla değişti, metinler bulanıklaştı.' : 'Gerçek isimler görünüyor.' });
}
// Sunum modu: menüler gizlenir, ekranda yalnızca ofis kalır (ekran kaydı için)
function togglePresent(on) {
  const v = on === undefined ? !document.body.classList.contains('present') : on;
  document.body.classList.toggle('present', v);
  setTimeout(() => { resizeCanvas(); if (v) fitView(true); }, 60);
}

async function refresh() {
  try {
    rawData = await (await fetch('/api/state')).json();
    applyPrivacy();
    $('err').innerHTML = '';
    // arayüz dosyaları güncellendiyse sayfa kendini yeniler
    if (data.build) { if (!refresh.build) refresh.build = data.build; else if (refresh.build !== data.build) { location.reload(); return; } }
  } catch {
    $('err').innerHTML = '<div class="err-banner">Ofis sunucusuna ulaşılamıyor. Masaüstündeki <b>Ajan Ofisi</b> kısayolunu yeniden aç.</div>';
    return;
  }
  rebuildIfNeeded();
  syncEntities();
  processEvents();
  renderAll();
  if (firstLoad) { firstLoad = false; if (!openFromHash()) awaySummary(); }
}
// Doğrudan bağlantı: #ajan=<id>&sekme=gorev · #oda=<id> · #rapor · #ara=<metin> · #isik=gece
// #gizli · #sunum · #git=<oda id>&z=2.5 (odaya yakınlaş, panel açmadan)
function openFromHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('isik')) settings.night = { gece: 'night', gunduz: 'day' }[h.get('isik')] || 'auto';
  if (h.has('gizli') && !settings.privacy) togglePrivacy();
  if (h.has('sunum')) { document.body.classList.add('present'); resizeCanvas(); fitView(false); }
  if (h.get('git')) {
    // kamerayı animasyonsuz yerleştir (ekran görüntüsü / kayıt için)
    const r = worldRoomOf(h.get('git')) || (world && world.rooms.find((x) => x.kind === h.get('git')));
    if (r) {
      const z = +h.get('z') || Math.min(3, (cv.clientWidth - panelW() - 60) / (r.w * T));
      cam.fly = null; cam.z = z;
      cam.x = (r.x + r.w / 2) * T - (cv.clientWidth - panelW()) / z / 2;
      cam.y = (r.y + STRIP / 2) * T - cv.clientHeight / z / 2;
    }
  }
  if (h.get('ajan')) { openAgent(h.get('ajan'), h.get('sekme') || 'ozet', !h.get('git')); return true; }
  if (h.has('gizli') || h.has('sunum') || h.get('git')) return true;
  if (h.get('ajan')) { openAgent(h.get('ajan'), h.get('sekme') || 'ozet', true); return true; }
  if (h.get('oda')) { openRoom(h.get('oda'), h.get('sekme') || 'ozet', true); return true; }
  if (h.has('rapor')) { openReport(); return true; }
  if (h.has('ara')) { openPalette(h.get('ara') || ''); return true; }
  return h.has('isik');
}
window.addEventListener('hashchange', () => { if (data) openFromHash(); });
function renderAll() {
  renderChips(); renderSide(); renderDrawer(false); renderBanner(); renderFollow();
  const waiting = data.agents.filter((a) => a.status === 'bekliyor').length;
  document.title = (waiting ? `(${waiting}) ` : '') + 'Ajan Ofisi';
  $('activeBtn').textContent = onlyActive ? 'Aktif odalar' : 'Tüm odalar';
  $('activeBtn').classList.toggle('on', onlyActive);
  $('miniInfo').textContent = `${world ? world.rooms.filter((r) => r.kind === 'office').length : 0} proje odası`;
}

// ---------- olaylar, bildirimler ----------
function processEvents() {
  const evs = data.events || [];
  const maxId = evs.reduce((m, e) => Math.max(m, e.id), 0);
  // olay dosyası sıfırlandıysa sayaçlar da geri çekilir, yoksa yeni olaylar kaçar
  if (lastEventId !== null && maxId < lastEventId) lastEventId = maxId;
  if (feedSeen > maxId) { feedSeen = maxId; store.set('feedSeen', maxId); }
  if (lastEventId === null) { lastEventId = maxId; store.set('lastEventId', maxId); return; }
  const fresh = evs.filter((e) => e.id > lastEventId).reverse();
  if (!fresh.length) return;
  lastEventId = maxId; store.set('lastEventId', maxId);
  if (firstLoad) return;   // açılışta biriken olaylar "sen yokken" özetinde gösterilir
  for (const e of fresh.slice(-4)) {
    const k = EVENT_KIND[e.type] || EVENT_KIND.start;
    toast({ icon: k.icon, color: k.color, title: `${e.title} ${k.verb}`, text: e.text || e.room, secret: !!e.text, ttl: e.type === 'done' ? 14000 : 8000,
      onClick: () => e.agentId ? openAgent(e.agentId, 'ozet', true) : openRoom(e.roomId, 'gecmis', true) });
    if (e.type === 'done' || e.type === 'task-done' || e.type === 'task-fail') { chime(e.type === 'task-fail'); notifyDesktop(e, k); }
  }
}
let audioCtx = null;
document.addEventListener('pointerdown', () => { if (!audioCtx) try { audioCtx = new AudioContext(); } catch {} }, { once: true });
function chime(sad) {
  if (!settings.sound || !audioCtx) return;
  const notes = sad ? [440, 330] : [660, 880];
  notes.forEach((f, i) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + i * 0.13;
    o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.start(t); o.stop(t + 0.4);
  });
}
function notifyDesktop(e, k) {
  if (!settings.notify || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
  try { const n = new Notification(`${k.icon} ${e.title}`, { body: `${k.verb}${e.text ? ' — ' + plain(e.text).slice(0, 120) : ''}`, icon: '/ajan-ofisi.ico' }); n.onclick = () => { window.focus(); e.agentId && openAgent(e.agentId, 'ozet', true); }; } catch {}
}
function toast(o) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.borderLeftColor = o.color || 'var(--accent)';
  el.innerHTML = `<div class="ic">${o.icon || 'ℹ️'}</div><div class="tx"><b>${esc(o.title || '')}</b>${o.text ? `<div class="q ${o.secret ? 'secret' : ''}">${esc(plain(o.text))}</div>` : ''}</div>`;
  el.onclick = () => { if (o.onClick) o.onClick(); close(); };
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(close, o.ttl || 6000);
}

// "Sen yokken olanlar": uygulama açıldığında son ziyaretten beri biriken olaylar
function awaySummary() {
  const since = prevVisit;
  const evs = (data.events || []).filter((e) => since && e.t > since);
  const waiting = data.agents.filter((a) => a.status === 'bekliyor');
  if (!evs.length || Date.now() - since < 10 * 60e3) return;
  const done = evs.filter((e) => e.type === 'done' || e.type === 'task-done').length;
  $('rTitle').textContent = 'Sen yokken olanlar';
  $('copyReport').style.display = 'none';
  setHtml($('report'), `<div class="stats">
      <div class="stat"><b>${ago(since).replace(' önce', '')}</b><span>uzaktaydın</span></div>
      <div class="stat"><b>${evs.length}</b><span>olay</span></div>
      <div class="stat"><b>${done}</b><span>tamamlanan iş</span></div>
      <div class="stat"><b style="color:var(--wait)">${waiting.length}</b><span>senden yanıt bekliyor</span></div></div>
    <div class="feed">${evs.slice(0, 40).map(eventHtml).join('')}</div>
    <div style="margin-top:14px;display:flex;gap:8px"><button class="btn primary" data-act="inbox">Gelen kutusuna git</button><button class="btn" data-act="closemodal">Kapat</button></div>`);
  $('reportModal').classList.add('open');
}
setInterval(() => store.set('lastVisit', Date.now()), 30000);
window.addEventListener('beforeunload', () => store.set('lastVisit', Date.now()));
document.addEventListener('visibilitychange', () => store.set('lastVisit', Date.now()));

// ---------- üst çubuk ----------
function renderChips() {
  const counts = {};
  for (const a of data.agents) counts[a.status] = (counts[a.status] || 0) + 1;
  setHtml($('chips'), Object.entries(STATUS).map(([k, v]) =>
    `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}" title="${v.label} ajanları vurgula"><span class="dot" style="background:${v.color}"></span><span class="lbl">${v.label}</span> <b>${counts[k] || 0}</b></button>`).join(''));
}
function tickClock() {
  const d = new Date(), h = d.getHours();
  $('clock').textContent = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const phase = h < 6 ? '🌙 Gece' : h < 8 ? '🌅 Sabah' : h < 17 ? '☀️ Gündüz' : h < 20 ? '🌇 Akşamüstü' : '🌙 Gece';
  $('dayinfo').textContent = `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'short' })} · ${phase}`;
}

// ---------- yan panel ----------
function renderSide() {
  const waiting = data.agents.filter((a) => a.status === 'bekliyor').sort((a, b) => b.lastActivity - a.lastActivity);
  const working = data.agents.filter((a) => a.status === 'calisiyor');
  const runningTasks = data.tasks.filter((t) => t.status === 'calisiyor');
  const nIn = $('nInbox'); nIn.textContent = waiting.length; nIn.classList.toggle('hot', waiting.length > 0);
  const projects = data.rooms.filter((r) => r.dir || data.agents.some((a) => a.roomId === r.id));
  $('nProjects').textContent = projects.length;
  const unread = (data.events || []).filter((e) => e.id > feedSeen).length;
  const nF = $('nFeed'); nF.textContent = unread; nF.classList.toggle('hot', unread > 0 && sideTab !== 'feed');
  for (const b of $('sideTabs').children) b.classList.toggle('on', b.dataset.tab === sideTab);
  let html = '';
  if (sideTab === 'inbox') {
    if (waiting.length) {
      html += `<div class="group">Senden yanıt bekleyen · ${waiting.length}</div>`;
      html += waiting.map((a) => `<div class="card click waiting" data-agent="${esc(a.id)}">
        <div class="row"><span class="ttl">${esc(a.title)}</span><span class="meta">${ago(a.lastActivity)}</span></div>
        <div class="meta">${esc(roomName(a.roomId))}</div>
        <div class="snip secret">${esc(plain(firstPara(a.log && a.log.lastReply)).slice(0, 220))}</div>
        <div class="acts"><button class="btn small primary" data-agent="${esc(a.id)}" data-tab="gorev">Yanıtla</button><button class="btn small" data-agent="${esc(a.id)}" data-tab="ozet">Raporu oku</button><button class="btn small ghost" data-goto="${esc(a.id)}">📍 Haritada</button></div>
      </div>`).join('');
    }
    if (working.length || runningTasks.length) {
      html += `<div class="group">Şu an çalışan · ${working.length + runningTasks.filter((t) => !t.agentId).length}</div>`;
      html += working.map((a) => `<div class="card click working" data-agent="${esc(a.id)}">
        <div class="row"><span class="dot" style="background:var(--work)"></span><span class="ttl">${esc(a.title)}</span><span class="meta">${esc(toolVerb(a.log && a.log.lastTool))}</span></div>
        <div class="meta">${esc(roomName(a.roomId))}</div>
        ${a.log && a.log.lastPrompt ? `<div class="snip secret">“${esc(plain(a.log.lastPrompt).slice(0, 160))}”</div>` : ''}</div>`).join('');
      html += runningTasks.filter((t) => !t.agentId).map((t) => `<div class="card click working" data-room="${esc(t.roomId)}" data-tab="gecmis">
        <div class="row"><span>👷</span><span class="ttl">Görev ajanı #${t.id}</span><span class="meta">${ago(t.started)}</span></div>
        <div class="meta">${esc(t.room)}</div><div class="snip secret">“${esc(t.prompt.slice(0, 160))}”</div></div>`).join('');
    }
    if (!waiting.length && !working.length && !runningTasks.length) html += `<div class="empty"><div class="big">✨</div><b>Her şey yolunda</b><br>Senden yanıt bekleyen ya da şu an çalışan ajan yok.</div>`;
    const idle = data.agents.filter((a) => a.status === 'bosta' && !a.custom).sort((a, b) => b.lastActivity - a.lastActivity).slice(0, 6);
    if (idle.length) {
      html += `<div class="group">Son çalışılanlar</div>`;
      html += idle.map((a) => `<div class="card click" data-agent="${esc(a.id)}"><div class="row"><span class="dot" style="background:var(--idle)"></span><span class="ttl">${esc(a.title)}</span><span class="meta">${ago(a.lastActivity)}</span></div><div class="meta">${esc(roomName(a.roomId))}</div></div>`).join('');
    }
  } else if (sideTab === 'projects') {
    html += `<input id="projSearch" placeholder="Proje ara…" value="${esc(projQuery)}" style="width:100%;padding:8px 11px;border-radius:9px;border:1px solid var(--line-2);background:var(--panel);margin-bottom:10px">`;
    const list = projects.filter((r) => !projQuery || norm(r.name).includes(norm(projQuery))).sort((a, b) => b.lastActivity - a.lastActivity);
    html += list.map((r) => {
      const ag = data.agents.filter((a) => a.roomId === r.id);
      const c = (s) => ag.filter((a) => a.status === s).length;
      const hours = sumHours(ag);
      const max = Math.max(1, ...hours);
      return `<div class="card click ${c('bekliyor') ? 'waiting' : c('calisiyor') ? 'working' : ''}" data-room="${esc(r.id)}">
        <div class="row"><span class="ttl">${esc(r.name)}</span>
          ${c('calisiyor') ? `<span class="pill" style="color:var(--work);border-color:var(--work)">⚡ ${c('calisiyor')}</span>` : ''}
          ${c('bekliyor') ? `<span class="pill" style="color:var(--wait);border-color:var(--wait)">✋ ${c('bekliyor')}</span>` : ''}</div>
        <div class="row" style="margin-top:4px"><span class="meta" style="flex:1">${ag.length} sohbet · ${ago(r.lastActivity)}${r.git ? ` · ⎇ ${r.git.todayCommits.length} commit` : ''}</span>
          <span class="spark" title="Bugünkü saatlik aktivite">${hours.slice(6).map((v) => `<i style="height:${Math.round(v / max * 100)}%"></i>`).join('')}</span></div>
      </div>`;
    }).join('') || '<div class="empty">Eşleşen proje yok.</div>';
  } else {
    const evs = data.events || [];
    html += evs.length ? `<div class="feed">${evs.slice(0, 120).map(eventHtml).join('')}</div>`
      : `<div class="empty"><div class="big">📜</div>Henüz olay yok.<br>Ajanlar çalışmaya başladığında ve işlerini bitirdiğinde burada görünecek.</div>`;
  }
  const body = $('sideBody');
  const focused = document.activeElement && document.activeElement.id === 'projSearch';
  const pos = focused ? document.activeElement.selectionStart : 0;
  setHtml(body, html);
  if (focused) { const i = $('projSearch'); i.focus(); i.setSelectionRange(pos, pos); }
  if (sideTab === 'feed' && evsMax() > feedSeen) { feedSeen = evsMax(); store.set('feedSeen', feedSeen); }
}
const evsMax = () => (data.events || []).reduce((m, e) => Math.max(m, e.id), 0);
function eventHtml(e) {
  const k = EVENT_KIND[e.type] || EVENT_KIND.start;
  return `<div class="ev ${e.id > feedSeen ? 'new' : ''}" ${e.agentId ? `data-agent="${esc(e.agentId)}"` : `data-room="${esc(e.roomId)}" data-tab="gecmis"`}>
    <div class="ic" style="background:${k.color}22;color:${k.color}">${k.icon}</div>
    <div class="tx"><b>${esc(e.title)}</b> ${k.verb}<div class="q">${esc(e.room)}${e.text ? ' · <span class="secret">' + esc(plain(e.text)) + '</span>' : ''}</div></div>
    <time title="${new Date(e.t).toLocaleString('tr-TR')}">${new Date(e.t).toDateString() === new Date().toDateString() ? fmtTime(e.t) : ago(e.t)}</time></div>`;
}
const roomName = (id) => (data.rooms.find((r) => r.id === id) || {}).name || '';
function sumHours(agents) {
  const h = new Array(24).fill(0);
  for (const a of agents) if (a.log && a.log.hours && a.lastActivity >= startOfDay()) a.log.hours.forEach((v, i) => { h[i] += v; });
  return h;
}
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

// ---------- sağ panel ----------
function openAgent(id, tab, fly) {
  const a = data.agents.find((x) => x.id === id);
  if (!a) return;
  ensureVisible(a.roomId);
  const r = worldRoomOf(a.roomId);
  sel = { agentId: id, roomId: a.roomId, roomIdx: r ? r.idx : -1 };
  dTab = tab || 'ozet';
  if (fly) { const e = ents.get(id); if (e) flyToEnt(e); }
  renderDrawer(true);
}
function openRoom(roomId, tab, fly) {
  ensureVisible(roomId);
  const r = worldRoomOf(roomId);
  sel = { roomId, roomIdx: r ? r.idx : -1 };
  dTab = tab || 'ozet';
  if (fly && r) flyToRoom(r);
  renderDrawer(true);
}
function openCommon(idx) { sel = { common: idx, roomIdx: idx }; dTab = 'ozet'; renderDrawer(true); }
function closeDrawer() { sel = null; renderDrawer(true); }

let builtKey = null;
function renderDrawer(force) {
  const dr = $('drawer');
  if (!sel || !data) { dr.classList.remove('open'); builtKey = null; return; }
  dr.classList.add('open');
  if (sel.common !== undefined) return renderCommon(force);
  const a = sel.agentId && data.agents.find((x) => x.id === sel.agentId);
  const room = data.rooms.find((r) => r.id === sel.roomId);
  const tasks = data.tasks.filter((t) => a ? t.agentId === a.id : (t.roomId === sel.roomId && !t.agentId));
  // başlık
  if (a) {
    const s = STATUS[a.status], e = ents.get(a.id);
    const where = e && e.state !== 'seat' ? (e.state === 'poi' && e.poi ? (e.poi.area || 'Koridor') : 'koridorda yürüyor') : '';
    $('dTitle').textContent = a.title;
    setHtml($('dSub'), `<span class="pill" style="color:${s.color};border-color:${s.color}">${s.icon} ${s.label}</span><span>${esc(room ? room.name : '')}</span>${a.custom ? '' : `<span>son hareket ${ago(a.lastActivity)}</span>`}${where ? `<span>📍 ${esc(where)}</span>` : ''}`);
    drawAvatar(e || { id: a.id, kind: 'agent', a, dir: 'down', state: 'idle', phase: 0 });
    setHtml($('dActs'), `<button class="btn small" data-goto="${esc(a.id)}">📍 Haritada göster</button>
      <button class="btn small ${cam.follow === a.id ? 'primary' : ''}" data-follow="${esc(a.id)}">👁 ${cam.follow === a.id ? 'Takibi bırak' : 'Takip et'}</button>
      ${room && room.dir ? `<button class="btn small" data-open="${esc(room.id)}">📂 Klasörü aç</button>` : ''}
      ${a.log && a.log.lastReply ? `<button class="btn small" data-copy="reply">⧉ Raporu kopyala</button>` : ''}`);
  } else {
    $('dTitle').textContent = room ? room.name : '';
    const ag = data.agents.filter((x) => x.roomId === sel.roomId);
    setHtml($('dSub'), room && room.custom
      ? `<span class="pill" style="color:#c58bff;border-color:#c58bff">🎓 Özel oda</span><span>${ag.length} ajan</span>`
      : `<span class="pill" style="color:var(--accent);border-color:var(--accent)">🏢 Proje odası</span><span>${ag.length} sohbet</span><span>son hareket ${ago(room && room.lastActivity)}</span>`);
    drawAvatar(null, room && room.custom ? '🎓' : '🏢');
    setHtml($('dActs'), `${worldRoomOf(sel.roomId) ? `<button class="btn small" data-gotoroom="${esc(sel.roomId)}">📍 Odaya git</button>` : ''}
      ${room && room.dir ? `<button class="btn small" data-open="${esc(room.id)}">📂 Klasörü aç</button>` : ''}`);
  }
  // klasörü olmayan özel oda/ajana görev verilemez: yalnızca Özet sekmesi
  const canTask = a ? !a.custom || !!(room && room.dir) : !!(room && room.dir) || !(room && room.custom);
  if (!canTask) dTab = 'ozet';
  const tabs = canTask ? [['ozet', 'Özet'], ['gorev', 'Görev ver'], ['gecmis', `Görevler${tasks.length ? ' · ' + tasks.length : ''}`]] : [['ozet', 'Özet']];
  setHtml($('dTabs'), tabs.map(([k, l]) => `<button class="tab ${dTab === k ? 'on' : ''}" data-dtab="${k}">${l}</button>`).join(''));
  const key = JSON.stringify([sel.agentId, sel.roomId, dTab]);
  if (dTab === 'gorev') {
    if (force || builtKey !== key) { $('dBody').innerHTML = taskFormHtml(a, room); $('dBody')._html = null; builtKey = key; }
    setHtml($('gWarn'), data.auth && !data.auth.loggedIn ? `<div class="warn">🔑 <span style="flex:1">Görev göndermek için Claude komut satırına <b>bir kerelik</b> giriş gerekiyor.</span><button class="btn small primary" data-act="login">Giriş yap</button></div>` : '');
    renderCtx();
    return;
  }
  builtKey = key;
  if (dTab === 'gecmis') {
    setHtml($('dBody'), tasks.length ? tasks.map(taskHtml).join('') : `<div class="empty"><div class="big">📭</div>Buradan henüz görev verilmedi.<br><button class="btn small primary" data-dtab="gorev" style="margin-top:10px">Görev ver</button></div>`);
    for (const el of $('dBody').querySelectorAll('.steps')) el.scrollTop = el.scrollHeight;
    return;
  }
  setHtml($('dBody'), a ? agentSummaryHtml(a, room) : roomSummaryHtml(room));
}
function customSummaryHtml(a, room) {
  const e = ents.get(a.id);
  const doing = !e ? '' : e.state === 'poi' && e.poi ? `${e.poi.say} · ${e.poi.area || ''}` : e.state === 'walk' ? 'Yürüyor' : 'Masasında';
  return `<div class="sec"><h3>Kim?</h3><div class="bubblebox">
      <b style="font-size:15px">${esc(a.title)}</b>${a.role ? ` <span class="pill" style="color:#c58bff;border-color:#c58bff;margin-left:6px">${esc(a.role)}</span>` : ''}
      <div class="hint" style="margin-top:6px">Bulunduğu oda: <b>${esc(room ? room.name : '')}</b>. Bu, ofise senin eklediğin özel bir ajan; bir Claude sohbetine bağlı değil.</div></div></div>
    <div class="sec"><h3>Şu an</h3><div class="bubblebox">${esc(doing || '—')}</div></div>
    <div class="sec"><h3>Ne yapar?</h3><div class="bubblebox md" style="font-size:13px">
      <p>Boş zamanlarının çoğunda odasındaki tahtanın önüne geçip <b>ders anlatır</b>. Arada mutfağa, dinlenme alanına ya da toplantı odasına uğrar.</p>
      <p>Diğer ajanlar da zaman zaman derse gelip öğrenci sıralarına oturur.</p></div></div>
    <div class="sec"><h3>Düzenle</h3><div class="hint" style="margin-top:0">İsim, renk ve ajan sayısı proje klasöründeki <code>config.json</code> dosyasından değiştirilebilir. Odaya bir klasör (<code>"dir"</code>) eklenirse bu ajanlara görev de verilebilir.</div></div>`;
}
function agentSummaryHtml(a, room) {
  if (a.custom) return customSummaryHtml(a, room);
  const l = a.log || {};
  let h = '';
  if (a.status === 'bekliyor') h += `<div class="warn" style="margin-top:14px">✋ <span style="flex:1">Bu ajan işini bitirdi ve <b>senden yanıt bekliyor</b>. Masaüstü uygulamasında sohbete dönebilir ya da buradan görev verebilirsin.</span><button class="btn small primary" data-dtab="gorev">Yanıtla</button></div>`;
  if (l.lastPrompt) h += `<div class="sec"><h3>Son isteğin</h3><div class="bubblebox me md secret">${mdRender(l.lastPrompt)}</div></div>`;
  if (l.lastReply) h += `<div class="sec"><h3>Ajanın son raporu <button class="btn small" data-copy="reply">⧉ Kopyala</button></h3><div class="bubblebox ai md secret">${mdRender(l.lastReply)}</div></div>`;
  const hours = l.hours && a.lastActivity >= startOfDay() ? l.hours : new Array(24).fill(0);
  h += `<div class="sec"><h3>Bugünkü aktivite</h3>${chartHtml(hours)}</div>`;
  const tools = Object.entries(l.tools || {}).sort((x, y) => y[1] - x[1]).slice(0, 8);
  if (tools.length && a.lastActivity >= startOfDay()) {
    const merged = {};
    for (const [k, v] of tools) { const n = toolName(k); merged[n] = (merged[n] || 0) + v; }
    h += `<div class="sec"><h3>Bugün kullandığı araçlar</h3><div class="toolchips">${Object.entries(merged).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<span>${esc(k)}<b>${v}</b></span>`).join('')}</div></div>`;
  }
  if (a.artifacts.length) h += `<div class="sec"><h3>Yayınlanan sayfalar · ${a.artifacts.length}</h3><div class="links">${a.artifacts.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">↗ <span>${esc(x.title)}</span></a>`).join('')}</div></div>`;
  h += `<div class="sec"><h3>Bilgiler</h3><div class="bubblebox secret" style="font-size:12.5px;color:var(--muted)">
    ${a.model ? `Model: <b style="color:var(--ink)">${esc(a.model)}</b><br>` : ''}
    Başladı: ${a.createdAt ? new Date(a.createdAt).toLocaleString('tr-TR') : '—'}<br>
    ${l.todayPrompts ? `Bugün ${l.todayPrompts} mesaj<br>` : ''}
    Klasör: <span style="color:var(--ink)">${esc(a.cwd || '')}</span></div></div>`;
  return h;
}
function roomSummaryHtml(room) {
  if (!room) return '';
  const ag = data.agents.filter((x) => x.roomId === room.id).sort((x, y) => y.lastActivity - x.lastActivity);
  const c = (s) => ag.filter((a) => a.status === s).length;
  const today = ag.reduce((n, a) => n + (a.lastActivity >= startOfDay() ? (a.log && a.log.todayPrompts) || 0 : 0), 0);
  let h = `<div class="stats" style="margin-top:14px">
    <div class="stat"><b>${ag.length}</b><span>sohbet</span></div>
    <div class="stat"><b style="color:var(--work)">${c('calisiyor')}</b><span>çalışıyor</span></div>
    <div class="stat"><b style="color:var(--wait)">${c('bekliyor')}</b><span>yanıt bekliyor</span></div>
    <div class="stat"><b>${today}</b><span>bugün mesaj</span></div></div>`;
  if (ag.length) h += `<div class="sec"><h3>Odadaki ajanlar</h3><div class="agentlist">${ag.map((x) =>
    `<button data-agent="${esc(x.id)}"><span class="dot" style="background:${STATUS[x.status].color}"></span><span class="t">${esc(x.title)}</span><span class="m">${ago(x.lastActivity)}</span></button>`).join('')}</div></div>`;
  h += `<div class="sec"><h3>Bugünkü aktivite</h3>${chartHtml(sumHours(ag))}</div>`;
  const g = room.git;
  if (g) h += `<div class="sec"><h3>Git · ${esc(g.branch)}</h3><div class="bubblebox secret">${g.todayCommits.length
      ? g.todayCommits.map((x) => `<div style="padding:3px 0"><code style="color:var(--accent)">${esc(x.h)}</code> ${esc(x.s)} <span style="color:var(--muted)">· ${esc(x.a)}</span></div>`).join('')
      : '<span style="color:var(--muted)">Bugün commit yok.</span>'}${g.changed ? `<div class="hint">⚠ ${g.changed} dosyada kaydedilmemiş değişiklik var.</div>` : ''}</div></div>`;
  if (room.dir) h += `<div class="sec"><h3>Klasör</h3><div class="bubblebox" style="font-size:12.5px">${esc(room.dir)}</div></div>`;
  return h;
}
function chartHtml(hours) {
  const max = Math.max(1, ...hours), now = new Date().getHours(), total = hours.reduce((s, v) => s + v, 0);
  if (!total) return `<div class="bubblebox" style="color:var(--muted);font-size:12.5px">Bugün henüz hareket yok.</div>`;
  return `<div class="chart">${hours.map((v, i) => `<i class="${i === now ? 'now' : ''}" style="height:${Math.max(2, Math.round(v / max * 100))}%" title="${String(i).padStart(2, '0')}:00 · ${v} adım"></i>`).join('')}</div>
    <div class="chartx"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>`;
}
function renderCommon(force) {
  const r = world && world.rooms[sel.common];
  if (!r) return closeDrawer();
  const here = [...ents.values()].filter((e) => e.kind === 'agent' && e.state === 'poi' && e.poi && e.poi.room === r);
  const coming = [...ents.values()].filter((e) => e.kind === 'agent' && e.state === 'walk' && e.goal === 'poi' && e.poi && e.poi.room === r);
  $('dTitle').textContent = r.name;
  setHtml($('dSub'), `<span class="pill" style="color:var(--muted);border-color:var(--line-2)">Ortak alan</span><span>${esc((COMMON[r.kind] || {}).info || '')}</span>`);
  drawAvatar(null, { lobby: '🛎️', meeting: '💬', kitchen: '☕', lounge: '🛋️', server: '🖥️', wc: '🚻', storage: '📦' }[r.kind] || '🏢');
  setHtml($('dActs'), `<button class="btn small" data-gotoidx="${r.idx}">📍 Odaya git</button>`);
  setHtml($('dTabs'), '');
  const li = (e, m) => `<button data-agent="${esc(e.id)}"><span class="dot" style="background:${STATUS[e.a.status].color}"></span><span class="t">${esc(e.a.title)}</span><span class="m">${esc(m)}</span></button>`;
  setHtml($('dBody'), `<div class="sec"><h3>Şu an burada · ${here.length}</h3>${here.length ? `<div class="agentlist">${here.map((e) => li(e, e.poi.say)).join('')}</div>` : '<div class="bubblebox" style="color:var(--muted);font-size:12.5px">Şu an kimse yok. Boştaki ajanlar arada bir buraya uğrar.</div>'}</div>
    ${coming.length ? `<div class="sec"><h3>Yolda · ${coming.length}</h3><div class="agentlist">${coming.map((e) => li(e, 'geliyor')).join('')}</div></div>` : ''}`);
}
function drawAvatar(e, emoji) {
  const c = $('dAvatar'), g = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== 52 * dpr) { c.width = 52 * dpr; c.height = 52 * dpr; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
  if (!e) { g.font = `${26 * dpr}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji || '🏢', c.width / 2, c.height / 2 + 2 * dpr); return; }
  g.imageSmoothingEnabled = false;
  g.setTransform(2.4 * dpr, 0, 0, 2.4 * dpr, 0, 0);
  const fake = Object.assign({}, e, { state: 'idle', dir: 'down', poi: null });
  drawPerson(g, fake, 10.8, 30, 'stand', performance.now());
}

function taskFormHtml(a, room) {
  const tpl = a ? ['Bugün yaptıklarını 5 maddede özetle', 'Sırada ne var? Önerini yaz', 'Yarım kalan bir şey var mı kontrol et', 'Son değişiklikleri gözden geçir, hata ara']
    : ['Bu projenin durumunu özetle', 'Klasördeki dosyaları incele ve ne olduğunu anlat', 'Yapılacaklar listesi çıkar', 'Hata ya da eksik var mı kontrol et'];
  return `<div class="sec"><div id="gWarn"></div><div id="gCtx"></div>
    <div class="templates">${tpl.map((t) => `<button data-tpl="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <textarea id="fPrompt" placeholder="${a ? 'Bu ajana ne yapmasını istiyorsun? Ajan bu sohbetin geçmişini hatırlar.' : 'Bu projede ne yapılsın? Yeni bir görev ajanı binaya gelip çalışır.'}"></textarea>
    <div class="modes">
      <label><input type="radio" name="mode" value="plan" checked><span><b>Sadece incele</b><small>Okur, plan yapar, dosyaya dokunmaz</small></span></label>
      <label><input type="radio" name="mode" value="edit"><span><b>Düzenleyebilir</b><small>Dosyaları değiştirebilir, komut çalıştırmaz</small></span></label>
    </div>
    <div class="sendrow"><button class="btn primary" id="fSend">Görevi gönder</button><span class="hint" style="margin:0"><kbd>Ctrl</kbd> + <kbd>Enter</kbd></span></div>
    <div class="hint">${a ? 'Ajan bu sohbetin bağlamıyla ayrı bir kopyada çalışır; masaüstündeki asıl sohbetin bozulmaz. Sonuç “Görevler” sekmesine düşer.' : 'Turuncu kasklı bir görev ajanı girişten gelip odadaki misafir masasına oturur. Sonuç “Görevler” sekmesine düşer.'}</div></div>`;
}
function renderCtx() {
  const c = sel && sel.continueTaskId && data.tasks.find((t) => t.id === sel.continueTaskId);
  setHtml($('gCtx'), c ? `<div class="ctxbar">↳ <span><b>#${c.id}</b> “<span class="secret">${esc(c.prompt.slice(0, 50))}</span>” görevine devam</span><a href="#" data-act="uncont">vazgeç</a></div>` : '');
}
function taskHtml(t) {
  const [label, color] = TASK_STATUS[t.status] || [t.status, 'var(--muted)'];
  return `<div class="task"><div class="th"><span class="tag" style="color:${color};border-color:${color}">${label}</span>
    <b class="secret" title="${settings.privacy ? '' : esc(t.prompt)}">${t.parentId ? '↳ ' : ''}${esc(t.prompt)}</b>
    ${t.status === 'calisiyor' ? `<button class="btn small" data-stop="${t.id}">Durdur</button>`
      : `<span class="hint" style="margin:0">${new Date(t.started).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${t.cost ? ' · $' + t.cost.toFixed(2) : ''}</span>
         ${t.sessionId ? `<button class="btn small" data-cont="${t.id}">Devam et</button>` : ''}`}</div>
    ${t.result ? `<div class="tb md secret">${mdRender(t.result)}</div>`
      : `<div class="steps secret">${t.steps.slice(-40).map((s) => `<div class="t-${s.k}">${s.k === 'tool' ? '› ' : ''}${esc(s.t)}</div>`).join('') || '<div>Başlıyor…</div>'}</div>`}
  </div>`;
}
async function sendTask() {
  const ta = $('fPrompt');
  const prompt = ta && ta.value.trim();
  if (!prompt || !sel) return;
  const btn = $('fSend'); btn.disabled = true;
  const mode = document.querySelector('input[name=mode]:checked').value;
  const r = await post('/api/task', { prompt, mode, agentId: sel.agentId, roomId: sel.roomId, continueTaskId: sel.continueTaskId || undefined });
  btn.disabled = false;
  if (r && !r.error) {
    ta.value = ''; sel.continueTaskId = null;
    toast({ icon: '📨', title: 'Görev iletildi', text: sel.agentId ? 'Ajan çalışmaya başlıyor.' : 'Görev ajanı binaya giriyor.', color: '#ff9f43' });
    dTab = 'gecmis';
    await refresh();
    renderDrawer(true);
  } else toast({ icon: '⚠️', title: 'Gönderilemedi', text: (r && r.error) || '', color: '#ff6b6b' });
}
async function post(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ajan-Ofisi': '1' }, body: JSON.stringify(body) });
    return await r.json();
  } catch (e) { return { error: e.message }; }
}

// ---------- banner, takip ----------
let bannerClosed = false;
try { bannerClosed = sessionStorage.getItem('bannerClosed') === '1'; } catch {}
function renderBanner() {
  const need = data.auth && !data.auth.loggedIn && !bannerClosed;
  setHtml($('bannerBox'), need ? `<div class="banner">🔑 <span><b>Görev gönderebilmek için</b> Claude komut satırına bir kerelik giriş gerekiyor.</span><button class="btn small primary" data-act="login">Giriş yap</button><button class="x" data-act="closebanner" style="width:28px;height:28px">✕</button></div>` : '');
}
function renderFollow() {
  const e = cam.follow && ents.get(cam.follow);
  setHtml($('followBox'), e ? `<div class="follow">👁 <span>Takip ediliyor: <b>${esc(e.a.title.slice(0, 30))}</b></span><button class="btn small" data-act="unfollow">Bırak</button></div>` : '');
}

// ---------- komut paleti ----------
let pItems = [], pIdx = 0;
function openPalette(q = '') {
  $('palette').classList.add('open');
  $('pInput').value = q; pIdx = 0; renderPalette();
  setTimeout(() => $('pInput').focus(), 10);
}
function closePalette() { $('palette').classList.remove('open'); }
function paletteItems(q) {
  const n = norm(q.trim());
  const cmds = [
    { g: 'Komutlar', ic: '📊', t: 'Günlük raporu aç', k: 'R', run: openReport },
    { g: 'Komutlar', ic: '🔲', t: 'Binayı ekrana sığdır', k: 'F', run: () => fitView(true) },
    { g: 'Komutlar', ic: '🏢', t: onlyActive ? 'Tüm odaları göster' : 'Sadece aktif odaları göster', run: toggleActive },
    { g: 'Komutlar', ic: '📥', t: 'Gelen kutusunu aç', run: () => setSideTab('inbox', true) },
    { g: 'Komutlar', ic: '📜', t: 'Olay akışını aç', run: () => setSideTab('feed', true) },
    { g: 'Komutlar', ic: settings.sound ? '🔇' : '🔔', t: settings.sound ? 'Sesli bildirimi kapat' : 'Sesli bildirimi aç', run: () => { settings.sound = !settings.sound; saveSettings(); } },
    { g: 'Komutlar', ic: '🌗', t: 'Işıklandırma: ' + ({ auto: 'gündüze al', day: 'geceye al', night: 'otomatiğe al' }[settings.night]), run: () => { settings.night = { auto: 'day', day: 'night', night: 'auto' }[settings.night]; saveSettings(); } },
    { g: 'Komutlar', ic: '🙈', t: settings.privacy ? 'Gizli modu kapat (isimleri göster)' : 'Gizli mod: isimleri gizle', k: 'H', run: togglePrivacy },
    { g: 'Komutlar', ic: '🎬', t: 'Sunum modu: menüleri gizle', k: 'P', run: () => togglePresent() },
    { g: 'Komutlar', ic: '🔑', t: 'Claude komut satırına giriş yap', run: login },
  ];
  const agents = data.agents.map((a) => ({ g: 'Ajanlar', ic: STATUS[a.status].icon, t: a.title, s: roomName(a.roomId) + ' · ' + STATUS[a.status].label, rank: (a.status === 'bekliyor' ? 3 : a.status === 'calisiyor' ? 2 : 0) + (a.lastActivity / 1e13), run: (shift) => openAgent(a.id, shift ? 'gorev' : 'ozet', true) }));
  const rooms = data.rooms.filter((r) => r.dir || data.agents.some((a) => a.roomId === r.id)).map((r) => ({ g: 'Projeler', ic: '🏢', t: r.name, s: data.agents.filter((a) => a.roomId === r.id).length + ' sohbet', rank: r.lastActivity / 1e13, run: (shift) => openRoom(r.id, shift ? 'gorev' : 'ozet', true) }));
  const commons = world ? world.rooms.filter((r) => !r.project).map((r) => ({ g: 'Ortak alanlar', ic: '📍', t: r.name, run: () => { flyToRoom(r); openCommon(r.idx); } })) : [];
  const match = (it) => !n || norm(it.t).includes(n) || norm(it.s || '').includes(n);
  const sortR = (l) => l.filter(match).sort((x, y) => (y.rank || 0) - (x.rank || 0));
  const out = [...sortR(agents).slice(0, n ? 12 : 6), ...sortR(rooms).slice(0, n ? 8 : 5), ...commons.filter(match).slice(0, 4), ...cmds.filter(match)];
  return out;
}
function renderPalette() {
  pItems = paletteItems($('pInput').value);
  pIdx = Math.min(pIdx, Math.max(0, pItems.length - 1));
  let g = null, html = '';
  pItems.forEach((it, i) => {
    if (it.g !== g) { g = it.g; html += `<div class="gh">${g}</div>`; }
    html += `<div class="it ${i === pIdx ? 'on' : ''}" data-pi="${i}"><span class="ic">${it.ic}</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.t)}${it.s ? ` <span style="color:var(--muted);font-size:12px">· ${esc(it.s)}</span>` : ''}</span>${it.k ? `<span class="k"><kbd>${it.k}</kbd></span>` : i === pIdx && (it.g === 'Ajanlar' || it.g === 'Projeler') ? '<span class="k">Enter: aç · Shift+Enter: görev ver</span>' : ''}</div>`;
  });
  $('pResults').innerHTML = html || '<div class="empty">Sonuç yok</div>';
  const on = $('pResults').querySelector('.it.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
$('pInput').addEventListener('input', () => { pIdx = 0; renderPalette(); });
$('pInput').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { pIdx = Math.min(pItems.length - 1, pIdx + 1); renderPalette(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { pIdx = Math.max(0, pIdx - 1); renderPalette(); e.preventDefault(); }
  else if (e.key === 'Enter') { const it = pItems[pIdx]; if (it) { closePalette(); it.run(e.shiftKey); } e.preventDefault(); }
  else if (e.key === 'Escape') closePalette();
});
$('pResults').addEventListener('click', (e) => { const el = e.target.closest('[data-pi]'); if (el) { const it = pItems[+el.dataset.pi]; closePalette(); it.run(e.shiftKey); } });
$('palette').addEventListener('click', (e) => { if (e.target === $('palette')) closePalette(); });

// ---------- rapor ----------
function openReport() {
  const r = buildReport();
  $('rTitle').textContent = 'Günlük rapor · ' + new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
  $('copyReport').style.display = '';
  setHtml($('report'), r.html);
  $('reportModal').classList.add('open');
}
function buildReport() {
  const start = startOfDay();
  const today = data.agents.filter((a) => a.lastActivity >= start).sort((a, b) => b.lastActivity - a.lastActivity);
  const commits = data.rooms.reduce((n, r) => n + (r.git ? r.git.todayCommits.length : 0), 0);
  const waiting = data.agents.filter((a) => a.status === 'bekliyor');
  const officeTasks = data.tasks.filter((t) => t.started >= start);
  const msgs = today.reduce((n, a) => n + ((a.log && a.log.todayPrompts) || 0), 0);
  const pages = today.reduce((n, a) => n + a.artifacts.length, 0);
  const byRoom = new Map();
  for (const a of today) { if (!byRoom.has(a.roomId)) byRoom.set(a.roomId, []); byRoom.get(a.roomId).push(a); }
  const html = `<div class="stats">
      <div class="stat"><b>${today.length}</b><span>bugün çalışan ajan</span></div>
      <div class="stat"><b>${byRoom.size}</b><span>proje</span></div>
      <div class="stat"><b>${msgs}</b><span>mesajın</span></div>
      <div class="stat"><b>${officeTasks.length}</b><span>ofisten görev</span></div>
      <div class="stat"><b>${commits}</b><span>commit</span></div>
      <div class="stat"><b style="color:var(--wait)">${waiting.length}</b><span>yanıt bekliyor</span></div></div>
    <div class="sec" style="margin-top:0"><h3>Gün boyu aktivite</h3>${chartHtml(sumHours(today))}</div>` +
    (today.length ? [...byRoom].map(([rid, list]) => `<div class="sec"><h3>${esc(roomName(rid))} · ${list.length} sohbet</h3>${list.map((a) => `
      <div class="rrow" data-agent="${esc(a.id)}"><h4>${esc(a.title)}</h4><span class="tag" style="color:${STATUS[a.status].color};border-color:${STATUS[a.status].color}">${STATUS[a.status].label}</span>
      <p class="secret">${esc(plain(firstPara(a.log && a.log.lastReply)).slice(0, 380))}</p></div>`).join('')}</div>`).join('')
      : '<div class="empty">Bugün henüz hareket yok.</div>');
  const text = `AJAN OFİSİ · GÜNLÜK RAPOR · ${new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}\n` +
    `${today.length} ajan · ${byRoom.size} proje · ${msgs} mesaj · ${officeTasks.length} ofis görevi · ${commits} commit · ${pages ? pages + ' yayınlanmış sayfa · ' : ''}${waiting.length} ajan yanıt bekliyor\n\n` +
    [...byRoom].map(([rid, list]) => `## ${roomName(rid)}\n` + list.map((a) => `- ${a.title} (${STATUS[a.status].label}): ${plain(firstPara(a.log && a.log.lastReply)).slice(0, 300)}`).join('\n')).join('\n\n');
  return { html, text };
}

// ---------- ayarlar ----------
function renderSettings() {
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${settings[key] === v ? 'on' : ''}" data-set="${key}" data-val="${v}">${l}</button>`).join('')}</div>`;
  setHtml($('settings'), `<h4>Ayarlar</h4>
    <div class="opt">Gizli mod (story için) ${seg('privacy', [[false, 'Kapalı'], [true, 'Açık']])}</div>
    <div class="opt">Sesli bildirim ${seg('sound', [[true, 'Açık'], [false, 'Kapalı']])}</div>
    <div class="opt">Masaüstü bildirimi ${seg('notify', [[true, 'Açık'], [false, 'Kapalı']])}</div>
    <div class="opt">İsim etiketleri ${seg('names', [['auto', 'Oto'], ['always', 'Hep'], ['never', 'Gizle']])}</div>
    <div class="opt">Işıklandırma ${seg('night', [['auto', 'Saate göre'], ['day', 'Gündüz'], ['night', 'Gece']])}</div>
    <div class="opt" style="display:block;color:var(--muted);font-size:12px">Claude giriş durumu: <b style="color:${data && data.auth && data.auth.loggedIn ? 'var(--work)' : 'var(--wait)'}">${data && data.auth && data.auth.loggedIn ? 'giriş yapılmış' : 'giriş gerekli'}</b>
      ${data && data.auth && !data.auth.loggedIn ? '<br><button class="btn small primary" data-act="login" style="margin-top:6px">Giriş yap</button>' : ''}</div>`);
}

// ---------- eylemler ----------
function setSideTab(t, show) { sideTab = t; store.set('sideTab', t); if (show && document.body.classList.contains('noside')) toggleSide(); renderSide(); }
function toggleSide() {
  const open = document.body.classList.contains('noside');
  document.body.classList.toggle('noside', !open);
  if (window.innerWidth >= 860) { settings.side = open; saveSettings(); }
  setTimeout(resizeCanvas, 220);
}
function toggleActive() { onlyActive = !onlyActive; store.set('onlyActive', onlyActive); cam.fitted = false; rebuildIfNeeded(); syncEntities(); renderAll(); }
async function login() {
  await post('/api/login', {});
  toast({ icon: '🔑', title: 'Giriş penceresi açıldı', text: 'Açılan pencerede /login yaz, tarayıcıda onayla, sonra /exit yaz.', ttl: 15000 });
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-agent],[data-room],[data-goto],[data-gotoroom],[data-gotoidx],[data-follow],[data-open],[data-f],[data-stop],[data-cont],[data-act],[data-dtab],[data-tpl],[data-copy],[data-set],[data-tab]');
  if (!t) { if (!e.target.closest('#settings,#setBtn')) $('settings').classList.remove('open'); return; }
  const d = t.dataset;
  if (d.act) {
    e.preventDefault();
    if (d.act === 'login') login();
    else if (d.act === 'closebanner') { bannerClosed = true; try { sessionStorage.setItem('bannerClosed', '1'); } catch {} renderBanner(); }
    else if (d.act === 'unfollow') { cam.follow = null; renderFollow(); renderDrawer(true); }
    else if (d.act === 'uncont') { sel.continueTaskId = null; renderCtx(); }
    else if (d.act === 'inbox') { $('reportModal').classList.remove('open'); setSideTab('inbox', true); }
    else if (d.act === 'closemodal') $('reportModal').classList.remove('open');
    return;
  }
  if (d.set !== undefined) {
    const v = d.val === 'true' ? true : d.val === 'false' ? false : d.val;
    if (d.set === 'privacy') { if (!!settings.privacy !== v) togglePrivacy(); renderSettings(); return; }
    settings[d.set] = v; saveSettings(); if (d.set === 'notify' && v && 'Notification' in window) Notification.requestPermission(); renderSettings(); return; }
  if (d.tpl) { const ta = $('fPrompt'); ta.value = d.tpl; ta.focus(); return; }
  if (d.copy) { const a = data.agents.find((x) => x.id === sel.agentId); try { await navigator.clipboard.writeText(a.log.lastReply); toast({ icon: '⧉', title: 'Rapor panoya kopyalandı' }); } catch { toast({ icon: '⚠️', title: 'Kopyalanamadı' }); } return; }
  if (d.cont) { sel.continueTaskId = Number(d.cont); dTab = 'gorev'; renderDrawer(true); setTimeout(() => $('fPrompt') && $('fPrompt').focus(), 30); return; }
  if (d.stop) { await post('/api/task/stop', { id: Number(d.stop) }); refresh(); return; }
  if (d.dtab && !d.agent && !d.room) { dTab = d.dtab; renderDrawer(true); if (dTab === 'gorev') setTimeout(() => $('fPrompt') && $('fPrompt').focus(), 30); return; }
  if (d.f) { filter = filter === d.f ? null : d.f; renderChips(); return; }
  if (d.open) { post('/api/open', { roomId: d.open }); toast({ icon: '📂', title: 'Klasör açılıyor' }); return; }
  if (d.follow) { cam.follow = cam.follow === d.follow ? null : d.follow; if (cam.follow) { const en = ents.get(d.follow); if (en) flyToEnt(en); } renderFollow(); renderDrawer(true); return; }
  if (d.goto) { const en = ents.get(d.goto); if (en) flyToEnt(en); else { const a = data.agents.find((x) => x.id === d.goto); if (a) openAgent(a.id, 'ozet', true); } return; }
  if (d.gotoroom) { const r = worldRoomOf(d.gotoroom); if (r) flyToRoom(r); return; }
  if (d.gotoidx) { flyToRoom(world.rooms[+d.gotoidx]); return; }
  if (d.agent) { $('reportModal').classList.remove('open'); openAgent(d.agent, d.tab || 'ozet', true); if (d.tab === 'gorev') setTimeout(() => $('fPrompt') && $('fPrompt').focus(), 60); return; }
  if (d.room) { $('reportModal').classList.remove('open'); openRoom(d.room, d.tab || 'ozet', true); return; }
  if (d.tab && t.closest('#sideTabs')) { setSideTab(d.tab); return; }
});
document.addEventListener('input', (e) => { if (e.target.id === 'projSearch') { projQuery = e.target.value; renderSide(); } });
document.addEventListener('click', (e) => { if (e.target.id === 'fSend') sendTask(); });
document.addEventListener('keydown', (e) => {
  const inField = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (e.target.id === 'fPrompt' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendTask(); return; }
  if (e.key === 'Escape') {
    if (document.body.classList.contains('present')) togglePresent(false);
    else if ($('palette').classList.contains('open')) closePalette();
    else if ($('reportModal').classList.contains('open')) $('reportModal').classList.remove('open');
    else if ($('settings').classList.contains('open')) $('settings').classList.remove('open');
    else if (inField) document.activeElement.blur();
    else if (sel) closeDrawer();
    else if (cam.follow) { cam.follow = null; renderFollow(); }
    return;
  }
  if (inField || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === '/') { e.preventDefault(); openPalette(); }
  else if (k === 'f') fitView(true);
  else if (k === 'r') openReport();
  else if (k === 'b') toggleSide();
  else if (k === 'h') togglePrivacy();
  else if (k === 'p') togglePresent();
  else if (k === '+' || k === '=') zoomAt(1.25, cv.clientWidth / 2, cv.clientHeight / 2);
  else if (k === '-') zoomAt(1 / 1.25, cv.clientWidth / 2, cv.clientHeight / 2);
  else if (k.startsWith('arrow')) { const s = 60 / cam.z; cam.fly = null; cam.follow = null; if (k === 'arrowleft') cam.x -= s; if (k === 'arrowright') cam.x += s; if (k === 'arrowup') cam.y -= s; if (k === 'arrowdown') cam.y += s; e.preventDefault(); }
});

// dünya etkileşimleri (office.js çağırır)
window.onWorldClick = (h) => {
  hideHint();
  if (!h) return;
  if (h.ent) {
    const e = h.ent;
    if (e.kind === 'robot') { toast({ icon: '🤖', title: 'Temizlik robotu', text: 'Koridorları pırıl pırıl tutuyor. Rahatsız etmeyelim.' }); return; }
    if (e.kind === 'visitor') { openRoom(e.task.roomId, 'gecmis'); sel.entId = e.id; return; }
    openAgent(e.id, 'ozet');
    return;
  }
  if (h.roomIdx >= 0) {
    const r = world.rooms[h.roomIdx];
    if (r.project) openRoom(r.project.id, 'ozet'); else openCommon(r.idx);
    return;
  }
  closeDrawer();
};
window.onWorldHover = (h, sx, sy) => {
  const tip = $('tip');
  let html = '';
  if (h && h.ent) {
    const e = h.ent, a = e.a;
    if (e.kind === 'robot') html = '<b>🤖 Temizlik robotu</b>';
    else {
      const s = STATUS[a.status];
      const doing = e.state === 'poi' && e.poi ? e.poi.say : e.state === 'walk' ? 'yürüyor' : a.status === 'calisiyor' ? toolVerb(a.log && a.log.lastTool) : '';
      html = `<b>${esc(a.title)}</b><div class="s"><span style="color:${s.color}">●</span> ${s.label}${doing ? ' · ' + esc(doing) : ''}${e.kind === 'visitor' ? ' · <span class="secret">' + esc(e.task.prompt.slice(0, 60)) + '</span>' : ''}</div>`;
    }
  } else if (h && h.roomIdx >= 0) {
    const r = world.rooms[h.roomIdx];
    const extra = r.kind === 'office' ? `${r.agents.length} sohbet · tıkla: odayı aç` : ((COMMON[r.kind] || {}).info || '');
    html = `<b>${esc(r.name)}</b><div class="s">${esc(extra)}</div>`;
  }
  cv.classList.toggle('hand', !!html);
  if (!html) { tip.style.display = 'none'; return; }
  tip.innerHTML = html; tip.style.display = 'block';
  tip.style.left = Math.min(sx + 16, cv.clientWidth - tip.offsetWidth - 6) + 'px';
  tip.style.top = Math.min(sy + 18, cv.clientHeight - tip.offsetHeight - 6) + 'px';
};
let hintHidden = false;
function hideHint() { if (hintHidden) return; hintHidden = true; $('hintBox').style.opacity = 0; }
setTimeout(hideHint, 12000);

// ---------- düğmeler ----------
$('sideBtn').onclick = toggleSide;
$('privBtn').onclick = togglePrivacy;
$('privBtn2').onclick = togglePrivacy;
$('presentBtn').onclick = () => togglePresent(true);
$('presentExit').onclick = () => togglePresent(false);
let presentTimer = null;
document.addEventListener('mousemove', () => {
  if (!document.body.classList.contains('present')) return;
  $('presentBar').classList.add('show');
  clearTimeout(presentTimer);
  presentTimer = setTimeout(() => $('presentBar').classList.remove('show'), 2200);
});
$('searchBtn').onclick = () => openPalette();
$('reportBtn').onclick = openReport;
$('setBtn').onclick = (e) => { e.stopPropagation(); renderSettings(); $('settings').classList.toggle('open'); };
$('dClose').onclick = closeDrawer;
$('rClose').onclick = () => $('reportModal').classList.remove('open');
$('reportModal').onclick = (e) => { if (e.target === $('reportModal')) $('reportModal').classList.remove('open'); };
$('copyReport').onclick = async () => { try { await navigator.clipboard.writeText(buildReport().text); toast({ icon: '⧉', title: 'Rapor panoya kopyalandı' }); } catch { toast({ icon: '⚠️', title: 'Kopyalanamadı' }); } };
$('zIn').onclick = () => zoomAt(1.25, cv.clientWidth / 2, cv.clientHeight / 2);
$('zOut').onclick = () => zoomAt(1 / 1.25, cv.clientWidth / 2, cv.clientHeight / 2);
$('zFit').onclick = () => fitView(true);
$('activeBtn').onclick = toggleActive;
window.addEventListener('resize', resizeCanvas);
new ResizeObserver(resizeCanvas).observe($('stage'));

// ---------- başlat ----------
resizeCanvas();
tickClock();
setInterval(tickClock, 15000);
setInterval(refresh, 4000);
setInterval(() => { if (data && sel && sel.common !== undefined) renderCommon(); if (data) renderFollow(); }, 1000);
refresh();
requestAnimationFrame(frame);
