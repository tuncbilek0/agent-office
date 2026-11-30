// Integration tests: start server.js against a throwaway home folder with one fake
// Claude desktop session, then check the HTTP API and its safety rules.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'server.js');
const encodeKey = (p) => p.replace(/[^a-zA-Z0-9]/g, '-');

let tmp, port, child;

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function request(pathname, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method,
      headers: Object.assign({ Host: `127.0.0.1:${port}` }, headers) }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch {}
        resolve({ status: res.statusCode, json, text: data });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { const r = await request('/api/ping'); if (r.status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-'));
  const home = path.join(tmp, 'home');
  const localAppData = path.join(tmp, 'localappdata');
  const projects = path.join(tmp, 'projects');
  const projectDir = path.join(projects, 'demo-project');
  fs.mkdirSync(projectDir, { recursive: true });

  // Fake Claude desktop session record
  const sessions = path.join(localAppData, 'Claude-Data', 'app', 'claude-code-sessions', 'org', 'user');
  fs.mkdirSync(sessions, { recursive: true });
  fs.writeFileSync(path.join(sessions, 'local_demo.json'), JSON.stringify({
    sessionId: 'local_demo', cliSessionId: 'cli-demo', title: 'Demo session',
    cwd: projectDir, model: 'test-model', createdAt: Date.now() - 60000, lastActivityAt: Date.now() - 30000,
  }));

  // Matching Claude Code transcript
  const logDir = path.join(home, '.claude', 'projects', encodeKey(projectDir));
  fs.mkdirSync(logDir, { recursive: true });
  const now = Date.now();
  const lines = [
    { type: 'user', timestamp: new Date(now - 20000).toISOString(), message: { content: 'Add a README' } },
    { type: 'assistant', timestamp: new Date(now - 10000).toISOString(),
      message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'README added.' }] } },
  ];
  fs.writeFileSync(path.join(logDir, 'cli-demo.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');

  port = await freePort();
  child = spawn(process.execPath, [SERVER], {
    env: Object.assign({}, process.env, {
      PORT: String(port), HOME: home, USERPROFILE: home, LOCALAPPDATA: localAppData,
      AGENT_OFFICE_PROJECTS_ROOT: projects, CLAUDE_EXE: '',
    }),
    stdio: 'ignore',
  });
  await waitForServer();
});

after(() => {
  if (child) child.kill();
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

test('ping answers', async () => {
  const r = await request('/api/ping');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
});

test('state lists project rooms and desktop sessions', async () => {
  const r = await request('/api/state');
  assert.equal(r.status, 200);
  const room = r.json.rooms.find((x) => x.name === 'demo-project');
  assert.ok(room, 'demo-project room is listed');
  const agent = r.json.agents.find((a) => a.title === 'Demo session');
  assert.ok(agent, 'demo session is listed as an agent');
  assert.equal(agent.roomId, room.id);
  assert.equal(agent.log.lastPrompt, 'Add a README');
  assert.equal(agent.log.lastReply, 'README added.');
});

test('serves the UI', async () => {
  const r = await request('/');
  assert.equal(r.status, 200);
  assert.match(r.text, /<canvas id="cv">/);
});

test('refuses requests with a foreign Host header (DNS rebinding)', async () => {
  const r = await request('/api/state', { headers: { Host: `evil.example:${port}` } });
  assert.equal(r.status, 403);
});

test('refuses write requests without the app header (CSRF)', async () => {
  const r = await request('/api/task', { method: 'POST', body: { prompt: 'hello' } });
  assert.equal(r.status, 404);
});

test('does not serve files outside the UI allow-list', async () => {
  for (const p of ['/..%2Fpackage.json', '/config.json', '/test/server.test.js']) {
    const r = await request(p);
    assert.equal(r.status, 404, p);
  }
});

test('rejects empty task prompts', async () => {
  const r = await request('/api/task', { method: 'POST', headers: { 'x-ajan-ofisi': '1' }, body: { prompt: '  ' } });
  assert.equal(r.status, 400);
});
