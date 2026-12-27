// Local Kubernetes lab site: terminal (left) + tasks (right).
// Usage: node server.js [labsDir]   (default: parent folder of this app)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execSync } = require('child_process');
const yaml = require('js-yaml');
const { WebSocketServer } = require('ws');
const pty = require('@lydell/node-pty');

const PORT = Number(process.env.PORT) || 7681;
const HOST = '127.0.0.1';
const LABS_DIR = path.resolve(process.argv[2] || process.env.LABS_DIR || path.join(__dirname, '..'));
const WORK_DIR = path.join(LABS_DIR, 'workspace');
fs.mkdirSync(WORK_DIR, { recursive: true });

function findBash() {
  if (process.platform !== 'win32') return '/bin/bash';
  const candidates = [
    process.env.GIT_BASH,
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe'),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  try {
    const git = execSync('where git', { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
    const b = path.join(path.dirname(path.dirname(git)), 'bin', 'bash.exe');
    if (fs.existsSync(b)) return b;
  } catch (_) {}
  console.error('Git Bash not found. Set GIT_BASH to the full path of bash.exe');
  process.exit(1);
}
const BASH = findBash();
const shellEnv = { ...process.env, TERM: 'xterm-256color', CHERE_INVOKING: '1', MSYS_NO_PATHCONV: '1' };

// ---------- labs ----------
function listLabFiles() {
  return fs.readdirSync(LABS_DIR).filter(f => /^lab.*\.ya?ml$/i.test(f)).sort();
}
function loadLab(file) {
  if (!listLabFiles().includes(file)) throw new Error('lab not found');
  const doc = yaml.load(fs.readFileSync(path.join(LABS_DIR, file), 'utf8'));
  return doc.lab || doc;
}

// Run a bash script (via stdin, so quoting is safe on Windows). Resolves {code, output}.
function runBash(script, timeoutMs = 300000) {
  return new Promise(resolve => {
    const p = spawn(BASH, ['-s'], { cwd: WORK_DIR, env: shellEnv, windowsHide: true });
    let out = '';
    const t = setTimeout(() => { out += '\n[timeout]'; p.kill(); }, timeoutMs);
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (out += d));
    p.on('error', e => { clearTimeout(t); resolve({ code: -1, output: String(e) }); });
    p.on('close', code => { clearTimeout(t); resolve({ code: code ?? -1, output: out.slice(-20000) }); });
    p.stdin.end(script.replace(/\r\n/g, '\n') + '\n');
  });
}
async function runList(cmds) {
  const results = [];
  for (const c of cmds || []) {
    const r = await runBash(c);
    results.push({ cmd: c, ...r });
  }
  return { ok: results.every(r => r.code === 0), results };
}


// ---------- check diagnostics ----------
// Splits "A &&\nB &&\nC" chains into steps, so a failed check can say which condition failed.
// Semantics stay the same: each chain short-circuits, and the script's exit code is unchanged.
const instCache = new Map();
function bashSyntaxOk(code) {
  try { return spawnSync(BASH, ['-n'], { input: code, windowsHide: true }).status === 0; } catch { return false; }
}
function instrument(script) {
  if (instCache.has(script)) return instCache.get(script);
  let result = null;
  try {
    const lines = script.replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
    const units = []; let buf = [];
    for (const ln of lines) {
      buf.push(ln);
      const andEnd = /&&\s*$/.test(ln);
      const text = buf.join('\n').replace(/&&\s*$/, '');
      if (bashSyntaxOk(text)) { units.push({ text, and: andEnd }); buf = []; }
    }
    if (!buf.length) {
      const steps = []; let out = ['__lastf=""'], chain = null;
      const flush = () => { if (chain) { out.push('[ -z "$__f" ]'); chain = null; } };
      for (const u of units) {
        if (!chain) { chain = true; out.push('__f=""'); }
        const k = steps.push(u.text) - 1;
        out.push(`[ -z "$__f" ] && { { ${u.text}\n} || { __f=${k}; __lastf=${k}; }; }`);
        if (!u.and) { out.push('[ -z "$__f" ]'); chain = null; }
      }
      flush();
      out.push('__rc=$?; [ $__rc -ne 0 ] && [ -n "$__lastf" ] && echo "__STEP_FAIL__ $__lastf"; exit $__rc');
      const full = out.join('\n');
      if (steps.length > 1 && bashSyntaxOk(full)) result = { script: full, steps };
    }
  } catch (_) { result = null; }
  instCache.set(script, result);
  return result;
}
// Re-run the read-only "$(kubectl get ...)" parts of a failed condition, to show the actual value.
async function actualValues(cond) {
  const subs = [...cond.matchAll(/\$\((kubectl [^()]*?(?:\{[^}]*\}[^()]*?)*)\)/g)].map(m => m[1])
    .filter(c => /\b(get|auth can-i)\b/.test(c) && !/\b(run|exec|delete|apply|patch|create)\b/.test(c)).slice(0, 3);
  const out = [];
  for (const c of subs) { const r = await runBash(c, 20000); out.push({ cmd: c, value: r.output.trim().slice(0, 400) }); }
  return out;
}

// ---------- http ----------
const STATIC = {
  '/': ['public/index.html', 'text/html'],
  '/app.js': ['public/app.js', 'text/javascript'],
  '/style.css': ['public/style.css', 'text/css'],
  '/vendor/xterm.js': ['node_modules/@xterm/xterm/lib/xterm.js', 'text/javascript'],
  '/vendor/xterm.css': ['node_modules/@xterm/xterm/css/xterm.css', 'text/css'],
  '/vendor/addon-fit.js': ['node_modules/@xterm/addon-fit/lib/addon-fit.js', 'text/javascript'],
};
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise(r => { let b = ''; req.on('data', d => (b += d)); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
}

const server = http.createServer(async (req, res) => {
  // localhost only: reject cross-site requests
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) return send(res, 403, { error: 'forbidden' });
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && STATIC[url.pathname]) {
      const [f, type] = STATIC[url.pathname];
      return send(res, 200, fs.readFileSync(path.join(__dirname, f)), type);
    }
    if (req.method === 'GET' && url.pathname === '/api/labs') {
      return send(res, 200, listLabFiles().map(file => {
        try { const l = loadLab(file); return { file, title: l.title, difficulty: l.difficulty, minutes: l.estimated_time_minutes, tasks: (l.tasks || []).length, required: (l.tasks || []).filter(t => !t.optional).length }; }
        catch (e) { return { file, title: file + ' (שגיאה בקובץ)', error: String(e.message) }; }
      }));
    }
    if (req.method === 'GET' && url.pathname === '/api/path') {
      const f = path.join(LABS_DIR, 'learning-path.yaml');
      if (!fs.existsSync(f)) return send(res, 404, { error: 'learning-path.yaml not found' });
      return send(res, 200, yaml.load(fs.readFileSync(f, 'utf8')));
    }
    if (req.method === 'GET' && url.pathname === '/api/lab') {
      return send(res, 200, loadLab(url.searchParams.get('file')));
    }
    if (req.method === 'POST' && url.pathname === '/api/run') {
      const { file, kind, taskId } = await readBody(req);
      const lab = loadLab(file);
      const task = (lab.tasks || []).find(t => String(t.id) === String(taskId));
      if (kind === 'setup') return send(res, 200, await runList(lab.initial_environment?.setup_commands));
      if (kind === 'cleanup') return send(res, 200, await runList(lab.cleanup_commands));
      if (kind === 'pre' && task) return send(res, 200, await runList(task.pre_task_commands));
      if (kind === 'check' && task?.validation_script) {
        const inst = instrument(task.validation_script);
        const r = await runBash(inst ? inst.script : task.validation_script);
        const m = /__STEP_FAIL__ (\d+)/.exec(r.output);
        const output = r.output.replace(/__STEP_FAIL__ \d+\n?/g, '');
        let failed = null;
        if (r.code !== 0 && m && inst) {
          const cond = inst.steps[+m[1]];
          failed = { index: +m[1], total: inst.steps.length, cond, actual: await actualValues(cond) };
        }
        return send(res, 200, { ok: r.code === 0, failed, results: [{ cmd: 'validation_script', code: r.code, output }] });
      }
      return send(res, 400, { error: 'bad request' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
});

// ---------- terminal over websocket ----------
const wss = new WebSocketServer({ server, path: '/term' });
wss.on('connection', (ws, req) => {
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) return ws.close();
  const term = pty.spawn(BASH, ['--login', '-i'], { name: 'xterm-256color', cols: 100, rows: 30, cwd: WORK_DIR, env: shellEnv });
  term.onData(d => ws.readyState === 1 && ws.send(d));
  term.onExit(() => ws.readyState === 1 && ws.close());
  ws.on('message', m => {
    let msg; try { msg = JSON.parse(m); } catch { return; }
    if (msg.type === 'input') term.write(msg.data);
    else if (msg.type === 'resize' && msg.cols > 0 && msg.rows > 0) term.resize(msg.cols, msg.rows);
  });
  ws.on('close', () => { try { term.kill(); } catch (_) {} });
});

server.listen(PORT, HOST, () => {
  const u = `http://localhost:${PORT}`;
  console.log(`\n  Kubernetes Labs  ->  ${u}\n  labs: ${LABS_DIR}\n  bash: ${BASH}\n  (Ctrl+C to stop)\n`);
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open ${u}` : `xdg-open ${u}`;
    try { execSync(cmd, { stdio: 'ignore' }); } catch (_) {}
  }
});
