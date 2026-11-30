// Ajan Ofisi — Claude masaüstü sohbetlerini piksel bir ofiste gösterir, projelere görev gönderir.
// Bağımlılık yok: `node server.js` → http://127.0.0.1:4747
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const PORT = Number(process.env.PORT) || 4747;
const HOME = os.homedir();
const CONFIG_PATH = path.join(__dirname, 'config.json');
// Projects folder: AGENT_OFFICE_PROJECTS_ROOT env var, else "projectsRoot" in config.json, else ~/Projects.
const DEFAULTS = { projectsRoot: process.env.AGENT_OFFICE_PROJECTS_ROOT || path.join(HOME, 'Projects'), showArchived: false, hiddenRooms: [], customRooms: [] };
const config = Object.assign({}, DEFAULTS);
// config.json her durum isteğinde yeniden okunur: özel oda/ajan eklemek için sunucuyu yeniden başlatmak gerekmez.
function loadConfig() {
  try { Object.assign(config, DEFAULTS, JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))); }
  catch { /* dosya yok ya da yarım yazılmış: son geçerli ayarlar kalır */ }
}
loadConfig();
const LOGS_ROOT = path.join(HOME, '.claude', 'projects');
const DATA_ROOT = path.join(process.env.LOCALAPPDATA || '', 'Claude-Data');
const TAIL_BYTES = 768 * 1024;

const safeReaddir = (p) => { try { return fs.readdirSync(p); } catch { return []; } };
const safeStat = (p) => { try { return fs.statSync(p); } catch { return null; } };
const clip = (s, n) => (s && s.length > n ? s.slice(0, n) + '…' : s || '');
const encodeKey = (p) => p.replace(/[^a-zA-Z0-9]/g, '-');

// ---------- claude.exe ----------
function findClaudeExe() {
  if (process.env.CLAUDE_EXE && fs.existsSync(process.env.CLAUDE_EXE)) return process.env.CLAUDE_EXE;
  const found = [];
  for (const d of safeReaddir(DATA_ROOT)) {
    const cc = path.join(DATA_ROOT, d, 'claude-code');
    for (const ver of safeReaddir(cc)) for (const h of safeReaddir(path.join(cc, ver))) {
      const exe = path.join(cc, ver, h, 'claude.exe');
      const st = safeStat(exe);
      if (st) found.push({ exe, t: st.mtimeMs });
    }
  }
  found.sort((a, b) => b.t - a.t);
  return found[0] ? found[0].exe : 'claude';
}

// ---------- masaüstü sohbet kayıtları ----------
// Claude-Data/<app>/claude-code-sessions/<org>/<user>/local_*.json : başlık, klasör, son etkinlik
function desktopSessions() {
  const out = [];
  for (const d of safeReaddir(DATA_ROOT)) {
    const root = path.join(DATA_ROOT, d, 'claude-code-sessions');
    for (const a of safeReaddir(root)) for (const b of safeReaddir(path.join(root, a))) {
      const dir = path.join(root, a, b);
      for (const f of safeReaddir(dir)) {
        if (!f.startsWith('local_') || !f.endsWith('.json')) continue;
        try {
          const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
          if (j.isArchived && !config.showArchived) continue;
          out.push(j);
        } catch {}
      }
    }
  }
  return out;
}

function roomOf(cwd) {
  const root = config.projectsRoot.toLowerCase() + path.sep;
  const c = (cwd || '').toLowerCase();
  if (c.startsWith(root)) {
    const name = cwd.slice(root.length).split(/[\\/]/)[0];
    return { id: encodeKey(name), name, dir: path.join(config.projectsRoot, name) };
  }
  return { id: 'bu-bilgisayar', name: 'Bu bilgisayar', dir: null };
}

function findLog(cliSessionId, cwd) {
  if (!cliSessionId) return null;
  const direct = path.join(LOGS_ROOT, encodeKey(cwd || ''), cliSessionId + '.jsonl');
  if (safeStat(direct)) return direct;
  for (const k of safeReaddir(LOGS_ROOT)) {
    const p = path.join(LOGS_ROOT, k, cliSessionId + '.jsonl');
    if (safeStat(p)) return p;
  }
  return null;
}

// Oturum dosyalarının yalnızca sonunu okur (dosyalar yüzlerce MB olabilir).
function readTail(file, bytes = TAIL_BYTES) {
  const st = fs.statSync(file);
  const len = Math.min(st.size, bytes);
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(len);
  fs.readSync(fd, buf, 0, len, st.size - len);
  fs.closeSync(fd);
  const lines = buf.toString('utf8').split('\n');
  if (len < st.size) lines.shift();
  const out = [];
  for (const l of lines) { if (l.trim()) try { out.push(JSON.parse(l)); } catch {} }
  return out;
}
const textOf = (c) => typeof c === 'string' ? c
  : Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text).join('\n') : '';
const isHumanPrompt = (t) => t && t.trim() && !t.trim().startsWith('<') && !t.startsWith('[Request interrupted');

// Son kullanıcı mesajı bulunana kadar daha geniş bir parçayı okur (araç çıktıları çok yer kaplayabilir).
function logSummary(file) {
  let s;
  for (const bytes of [TAIL_BYTES, 4 * 1024 * 1024, 16 * 1024 * 1024]) {
    s = summarize(readTail(file, bytes));
    if (s.lastPrompt || bytes >= fs.statSync(file).size) break;
  }
  return s;
}
function summarize(entries) {
  const s = { lastTs: 0, lastPrompt: '', lastReply: '', lastTool: '', lastKind: '', todayPrompts: 0,
    hours: new Array(24).fill(0), tools: {} };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (const e of entries) {
    if (e.isSidechain) continue;
    const ts = e.timestamp ? Date.parse(e.timestamp) : 0;
    // bugünkü saatlik aktivite (ajan mesajı + araç kullanımı)
    if (ts >= today.getTime() && (e.type === 'assistant' || e.type === 'user')) s.hours[new Date(ts).getHours()]++;
    if (e.type === 'assistant' && e.message && ts >= today.getTime() && Array.isArray(e.message.content))
      for (const c of e.message.content) if (c.type === 'tool_use') s.tools[c.name] = (s.tools[c.name] || 0) + 1;
    if (e.type === 'assistant' && e.message) {
      const c = e.message.content || [];
      const t = textOf(c);
      if (t.trim()) s.lastReply = t;
      const tool = Array.isArray(c) && c.filter((x) => x.type === 'tool_use').pop();
      if (tool) { s.lastTool = tool.name; s.lastKind = 'tool'; }
      else if (e.message.stop_reason === 'end_turn') s.lastKind = 'done';
      if (ts) s.lastTs = ts;
    } else if (e.type === 'user' && e.message) {
      const c = e.message.content;
      if (Array.isArray(c) && c.some((x) => x.type === 'tool_result')) s.lastKind = 'toolResult';
      else {
        // Masaüstü uygulaması mesajın başına <system-reminder> vb. bloklar ekler; onları atarız.
        const t = textOf(c).replace(/<(system-reminder|command-[a-z]+|local-command-[a-z]+|ide_[a-z_]+)>[\s\S]*?<\/\1>/g, '').trim();
        if (isHumanPrompt(t)) { s.lastPrompt = t; s.lastKind = 'prompt'; if (ts >= today.getTime()) s.todayPrompts++; }
      }
      if (ts) s.lastTs = ts;
    }
  }
  s.lastPrompt = clip(s.lastPrompt, 600);
  s.lastReply = clip(s.lastReply, 3000);
  return s;
}
const logCache = new Map(); // dosya → { mtime, size, v }
function cachedLog(file) {
  const st = file && safeStat(file);
  if (!st) return null;
  const hit = logCache.get(file);
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.v;
  const v = Object.assign(logSummary(file), { mtime: st.mtimeMs });
  logCache.set(file, { mtime: st.mtimeMs, size: st.size, v });
  return v;
}

// ---------- git ----------
const gitCache = new Map();
const git = (dir, args) => new Promise((res) => execFile('git', ['-C', dir, ...args],
  { windowsHide: true, timeout: 8000 }, (err, out) => res(err ? null : out.trim())));
async function gitInfo(dir) {
  if (!dir) return null;
  const hit = gitCache.get(dir);
  if (hit && Date.now() - hit.t < 30000) return hit.v;
  let v = null;
  if (safeStat(path.join(dir, '.git'))) {
    const [branch, log, status] = await Promise.all([
      git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']),
      git(dir, ['log', '--since=midnight', '--pretty=%h|%s|%ar', '-n', '20']),
      git(dir, ['status', '--porcelain']),
    ]);
    v = { branch, changed: status ? status.split('\n').length : 0,
      todayCommits: (log ? log.split('\n') : []).map((l) => { const [h, s, a] = l.split('|'); return { h, s, a }; }) };
  }
  gitCache.set(dir, { t: Date.now(), v });
  return v;
}

// ---------- görevler (claude -p) ----------
const CLAUDE_EXE = findClaudeExe();

// Görev geçmişi gorevler.json'da kalıcı tutulur; sunucu kapanıp açılınca geri yüklenir.
const TASKS_PATH = path.join(__dirname, 'gorevler.json');
const MAX_TASKS = 500;
const tasks = (() => {
  try {
    const list = JSON.parse(fs.readFileSync(TASKS_PATH, 'utf8'));
    for (const t of list) if (t.status === 'calisiyor') { t.status = 'durduruldu'; t.ended = t.ended || Date.now(); }
    return list;
  } catch { return []; }
})();
let taskSeq = tasks.reduce((m, t) => Math.max(m, t.id), 0);
let saveTimer = null;
function saveTasks() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = TASKS_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(tasks, null, 1));
    fs.renameSync(tmp, TASKS_PATH);
  }, 500);
}

function startTask({ roomId, agentId, prompt, mode, continueTaskId }) {
  const st = snapshot();
  const parent = continueTaskId && tasks.find((t) => t.id === continueTaskId);
  if (continueTaskId && !(parent && parent.sessionId)) throw new Error('Devam edilecek görev bulunamadı');
  if (parent) { agentId = parent.agentId; roomId = parent.roomId; }
  const agent = agentId && st.agents.find((a) => a.id === agentId);
  const room = st.rooms.find((r) => r.id === (agent ? agent.roomId : roomId));
  const cwd = (parent && parent.cwd && safeStat(parent.cwd) && parent.cwd)
    || (agent && agent.cwd && safeStat(agent.cwd) && agent.cwd) || (room && room.dir);
  if (!cwd) throw new Error(agent && agent.custom ? 'Bu özel ajanın bir çalışma klasörü yok. config.json\'da odaya "dir" eklersen görev verebilirsin.' : 'Çalışma klasörü bulunamadı');
  const permission = mode === 'edit' ? 'acceptEdits' : 'plan';
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', permission];
  // Ofisten başlayan bir göreve devam: aynı oturum sürer.
  if (parent) args.push('--resume', parent.sessionId);
  // Masaüstü sohbetinin bağlamıyla ama kopyasında çalışır: asıl sohbet bozulmaz.
  else if (agent && agent.cliSessionId) args.push('--resume', agent.cliSessionId, '--fork-session');

  const task = { id: ++taskSeq, roomId: room ? room.id : roomId, agentId: agent ? agent.id : null,
    parentId: parent ? parent.id : null, cwd,
    title: agent ? agent.title : 'Yeni görev', room: room ? room.name : '', prompt, mode: permission,
    started: Date.now(), ended: 0, status: 'calisiyor', steps: [], result: '', cost: 0 };
  tasks.unshift(task);
  if (tasks.length > MAX_TASKS) tasks.pop();
  saveTasks();
  pushEvent({ type: 'task-start', agentId: task.agentId, roomId: task.roomId, title: task.title, room: task.room, text: clip(prompt, 120), taskId: task.id });

  const child = spawn(CLAUDE_EXE, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { onEvent(task, JSON.parse(line)); } catch {}
    }
  });
  child.stderr.on('data', (d) => task.steps.push({ k: 'err', t: clip(d.toString('utf8'), 400) }));
  child.on('error', (e) => { task.status = 'hata'; task.result = 'Başlatılamadı: ' + e.message; task.ended = Date.now(); saveTasks(); });
  child.on('close', (code) => {
    task.ended = Date.now();
    if (task.status === 'calisiyor') task.status = code === 0 ? 'bitti' : 'hata';
    saveTasks();
    pushEvent({ type: task.status === 'bitti' ? 'task-done' : 'task-fail', agentId: task.agentId, roomId: task.roomId,
      title: task.title, room: task.room, text: clip(task.result || task.prompt, 160), taskId: task.id });
  });
  Object.defineProperty(task, 'kill', { value: () => child.kill(), enumerable: false });
  return task;
}
function onEvent(task, e) {
  if (e.type === 'system' && e.subtype === 'init') task.sessionId = e.session_id;
  if (e.type === 'assistant' && e.message) for (const c of e.message.content || []) {
    if (c.type === 'text' && c.text.trim()) task.steps.push({ k: 'text', t: clip(c.text, 800) });
    if (c.type === 'tool_use') task.steps.push({ k: 'tool', t: c.name + toolHint(c.input) });
  }
  if (e.type === 'result') {
    task.result = e.result || '';
    task.cost = e.total_cost_usd || 0;
    task.status = e.is_error ? 'hata' : 'bitti';
    if (/not logged in|\/login/i.test(task.result)) {
      task.status = 'hata';
      auth.failedAt = Date.now();
      task.result = '**Claude komut satırında giriş yapılmamış.** Bir kereye mahsus giriş gerekiyor: ' +
        '`Claude Giris.cmd` dosyasını çalıştır, açılan pencerede `/login` yaz ve tarayıcıda onayla. Sonra görevi tekrar gönder.';
    }
  }
  if (task.steps.length > 200) task.steps.splice(0, task.steps.length - 200);
  saveTasks();
}
function toolHint(input) {
  const v = input && (input.file_path || input.command || input.pattern || input.url || input.description);
  return v ? ' · ' + clip(String(v), 90) : '';
}

// ---------- durum ----------
function statusOf(log, lastActivityAt, running) {
  if (running) return 'calisiyor';
  // Dosya mtime'ı yalnızca "şu an yazılıyor mu" için; kopyalama/taşıma mtime'ı tazeleyebilir.
  if (log && Date.now() - log.mtime < 2 * 60e3 && log.lastKind !== 'done') return 'calisiyor';
  const last = Math.max((log && log.lastTs) || 0, lastActivityAt || 0);
  if (!last) return 'uyuyor';
  const age = Date.now() - last;
  if (log && log.lastKind === 'done' && age < 12 * 3600e3) return 'bekliyor';
  if (age < 3 * 24 * 3600e3) return 'bosta';
  return 'uyuyor';
}

function snapshot() {
  loadConfig();
  const rooms = new Map();
  for (const n of safeReaddir(config.projectsRoot)) {
    const dir = path.join(config.projectsRoot, n);
    const st = safeStat(dir);
    if (st && st.isDirectory()) rooms.set(encodeKey(n), { id: encodeKey(n), name: n, dir });
  }
  const agents = [];
  for (const s of desktopSessions()) {
    const room = roomOf(s.originCwd || s.cwd);
    if (!rooms.has(room.id)) rooms.set(room.id, room);
    const log = cachedLog(findLog(s.cliSessionId, s.cwd));
    const running = tasks.some((t) => t.agentId === s.sessionId && t.status === 'calisiyor');
    agents.push({
      id: s.sessionId, cliSessionId: s.cliSessionId, roomId: room.id, title: s.title || 'Adsız sohbet',
      cwd: s.cwd, model: s.model, createdAt: s.createdAt,
      lastActivity: Math.max(s.lastActivityAt || 0, (log && log.lastTs) || 0),
      status: statusOf(log, s.lastActivityAt, running),
      artifacts: (s.publishedArtifacts || []).map((a) => ({ url: a.url, title: a.title })),
      log,
    });
  }
  // config.json'daki özel odalar ve ajanlar (Claude sohbetine bağlı değiller)
  for (const cr of config.customRooms || []) {
    const id = 'ozel-' + encodeKey(cr.id || cr.name);
    rooms.set(id, { id, name: cr.name, dir: cr.dir && safeStat(cr.dir) ? cr.dir : null, custom: true, size: cr.size || '', style: cr.style || '' });
    (cr.agents || []).forEach((ca, i) => agents.push({
      id: `custom:${id}:${i}`, roomId: id, title: ca.title, short: ca.short || '', role: ca.role || '', custom: true,
      look: { shirt: ca.shirt, hair: ca.hair, glasses: !!ca.glasses },
      status: ca.status || 'bosta', lastActivity: 0, artifacts: [], log: null, createdAt: 0,
    }));
  }
  const list = [...rooms.values()].filter((r) => !config.hiddenRooms.includes(r.name));
  return { rooms: list, agents };
}

// ---------- olay akışı ----------
// Ajanların durum değişimleri ve ofis görevleri olaylar.json'a yazılır; pencere kapalıyken de birikir.
const EVENTS_PATH = path.join(__dirname, 'olaylar.json');
const events = (() => { try { return JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf8')); } catch { return []; } })();
let eventSeq = events.reduce((m, e) => Math.max(m, e.id), 0);
let eventTimer = null;
function pushEvent(e) {
  events.unshift(Object.assign({ id: ++eventSeq, t: Date.now() }, e));
  if (events.length > 400) events.length = 400;
  clearTimeout(eventTimer);
  eventTimer = setTimeout(() => {
    const tmp = EVENTS_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(events));
    fs.renameSync(tmp, EVENTS_PATH);
  }, 800);
}
const lastStatus = new Map();
function diffStatuses(agents, rooms) {
  const first = lastStatus.size === 0;
  for (const a of agents) {
    if (a.custom) continue;
    const prev = lastStatus.get(a.id);
    lastStatus.set(a.id, a.status);
    if (first || !prev || prev === a.status) continue;
    const room = rooms.find((r) => r.id === a.roomId);
    const base = { agentId: a.id, roomId: a.roomId, title: a.title, room: room ? room.name : '' };
    if (a.status === 'calisiyor') pushEvent(Object.assign(base, { type: 'start', text: clip(a.log && a.log.lastPrompt, 140) }));
    else if (a.status === 'bekliyor' && prev === 'calisiyor') pushEvent(Object.assign(base, { type: 'done', text: clip(firstPara(a.log && a.log.lastReply), 200) }));
  }
}
const firstPara = (s) => (s || '').split(/\n\s*\n/).find((p) => p.trim() && !p.trim().startsWith('#')) || '';

// ---------- giriş durumu ----------
const auth = { failedAt: 0 };
function authState() {
  const cred = safeStat(path.join(HOME, '.claude', '.credentials.json'));
  const loggedIn = !!(cred || process.env.ANTHROPIC_API_KEY) && !(auth.failedAt && cred && cred.mtimeMs < auth.failedAt);
  return { loggedIn };
}

async function state() {
  const st = snapshot();
  await Promise.all(st.rooms.map(async (r) => { r.git = await gitInfo(r.dir); }));
  for (const r of st.rooms) {
    const mine = st.agents.filter((a) => a.roomId === r.id);
    r.lastActivity = Math.max(0, ...mine.map((a) => a.lastActivity));
  }
  st.rooms.sort((a, b) => b.lastActivity - a.lastActivity);
  diffStatuses(st.agents, st.rooms);
  return { now: Date.now(), build: buildVersion(), claudeExe: CLAUDE_EXE, auth: authState(), rooms: st.rooms, agents: st.agents,
    events: events.slice(0, 150),
    tasks: tasks.slice(0, 150).map((t) => Object.assign({}, t, { steps: t.steps.slice(-40) })) };
}
// Arayüz dosyalarının en son değişme zamanı: açık pencereler bunu görünce kendini yeniler.
function buildVersion() {
  return Math.max(...['index.html', 'app.js', 'office.js', 'style.css'].map((f) => { const s = safeStat(path.join(__dirname, f)); return s ? s.mtimeMs : 0; }));
}
// Pencere kapalıyken de durum değişimleri yakalansın.
setInterval(() => { state().catch(() => {}); }, 10000);

// ---------- HTTP ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const readBody = (req) => new Promise((res, rej) => {
  let d = ''; req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
  req.on('end', () => { try { res(JSON.parse(d || '{}')); } catch (e) { rej(e); } });
});

// DNS rebinding protection: only answer requests addressed to this machine by name.
// A malicious site that rebinds its domain to 127.0.0.1 still sends its own Host header and is refused.
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);

http.createServer(async (req, res) => {
  try {
    if (!ALLOWED_HOSTS.has(String(req.headers.host || '').toLowerCase())) return send(res, 403, { error: 'forbidden host' });
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html'))
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'index.html')), 'text/html; charset=utf-8');
    // arayüz dosyaları (yalnızca bu klasördeki düz adlı .js/.css/.ico)
    const asset = /^\/([\w-]+)\.(js|css|ico)$/.exec(url.pathname);
    if (req.method === 'GET' && asset) {
      const file = path.join(__dirname, asset[1] + '.' + asset[2]);
      if (!safeStat(file)) return send(res, 404, { error: 'yok' });
      const type = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', ico: 'image/x-icon' }[asset[2]];
      return send(res, 200, fs.readFileSync(file), type);
    }
    if (req.method === 'GET' && url.pathname === '/api/ping') return send(res, 200, { ok: true });
    if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, await state());

    // Yazma istekleri yalnızca kendi arayüzümüzden: özel başlık başka sitelerin istek atmasını engeller.
    if (req.method !== 'POST' || req.headers['x-ajan-ofisi'] !== '1') return send(res, 404, { error: 'yok' });
    const b = await readBody(req);
    if (url.pathname === '/api/task') {
      if (!b.prompt || !String(b.prompt).trim()) return send(res, 400, { error: 'Görev metni boş' });
      return send(res, 200, startTask(b));
    }
    if (url.pathname === '/api/task/stop') {
      const t = tasks.find((x) => x.id === b.id);
      if (t && t.status === 'calisiyor' && t.kill) { t.kill(); t.status = 'durduruldu'; saveTasks(); }
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/login') {
      // Giriş penceresini kullanıcının ekranında açar; giriş adımlarını kullanıcı kendisi yapar.
      const p = path.join(__dirname, 'Claude Giris.cmd');
      spawn('cmd.exe', ['/c', 'start', '"Claude giris"', `"${p}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, cwd: __dirname }).unref();
      auth.failedAt = 0;
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/open') {
      const r = snapshot().rooms.find((x) => x.id === b.roomId);
      if (r && r.dir) spawn('explorer.exe', [r.dir], { detached: true, stdio: 'ignore' }).unref();
      return send(res, 200, { ok: !!(r && r.dir) });
    }
    send(res, 404, { error: 'yok' });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Ajan Ofisi hazır → http://127.0.0.1:${PORT}`);
  console.log(`Projeler: ${config.projectsRoot}`);
  console.log(`Claude:   ${CLAUDE_EXE}`);
});
