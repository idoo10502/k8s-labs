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


// ---------- lab environment (prerequisites) ----------
// initial_environment.required:        { <namespace>: [kind/name, ...], _cluster: [kind/name, ...] }
// initial_environment.required_checks: [{ name, check (bash, exit 0 = fine), help, manual }]   manual = the site can't create it
// The setup commands only create what is missing ("create", never "apply"), so running them again keeps the user's work.
const AUTO_CONTEXT = 'minikube'; // without a click, resources are only ever created in this kubectl context
const shq = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
const objKey = (ns, o) => `${ns} ${o}`;

function statusScript(required, checks) {
  const out = [
    'echo "__CTX__ $(kubectl config current-context 2>/dev/null)"',
    `kubectl get namespaces --request-timeout=10s -o jsonpath='{range .items[*]}__NS__ {.metadata.name} {.status.phase}{"\\n"}{end}' </dev/null || { echo __DOWN__; exit 0; }`,
  ];
  for (const [ns, objs] of Object.entries(required || {})) {
    if (!objs?.length) continue;
    const scope = ns === '_cluster' ? '' : `-n ${shq(ns)} `;
    out.push(`kubectl ${scope}get ${objs.map(shq).join(' ')} --ignore-not-found --request-timeout=20s -o name </dev/null 2>/dev/null | sed ${shq(`s|^|__OBJ__ ${ns} |`)}`);
  }
  (checks || []).forEach((c, i) => out.push(`( ${c.check}\n) </dev/null >/dev/null 2>&1 && echo "__CHK__ ${i}"`));
  return out.join('\n') + '\nexit 0';
}
async function envStatus(required, checks) {
  const lines = (await runBash(statusScript(required, checks), 60000)).output.split(/\r?\n/);
  const pick = tag => lines.filter(l => l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1).trim());
  const context = pick('__CTX__')[0] || '';
  const nss = new Map(pick('__NS__').map(l => l.split(' ')));
  if (lines.includes('__DOWN__') || !nss.size) return { cluster: false, context, missing: [], terminating: [] };
  // "deployment.apps/redis" -> "deployment/redis"
  const have = new Set(pick('__OBJ__').map(l => { const [ns, o] = l.split(' '); return objKey(ns, o.replace(/^([^./]+)\.[^/]*\//, '$1/')); }));
  const passed = new Set(pick('__CHK__').map(Number));
  const missing = [], terminating = [];
  for (const [ns, objs] of Object.entries(required || {})) {
    const gone = nss.get(ns) === 'Terminating';
    if (gone) terminating.push(ns);
    if (ns !== '_cluster' && (gone || !nss.has(ns))) missing.push({ name: `namespace/${ns}` });
    for (const o of objs || []) if (gone || !have.has(objKey(ns, o))) missing.push({ ns: ns === '_cluster' ? '' : ns, name: o });
  }
  (checks || []).forEach((c, i) => { if (!passed.has(i)) missing.push({ name: c.name, help: c.help, manual: !!c.manual }); });
  return { cluster: true, context, missing, terminating };
}
// A create command that only failed because the resource is already there is not a failure.
function markExisting(r) {
  const bad = r.output.split(/\r?\n/).filter(l => /error|fail|invalid|forbidden|not found|refused|timed? ?out/i.test(l) && !/already ?exists/i.test(l));
  return { ...r, exists: r.code !== 0 && /already ?exists/i.test(r.output) && !bad.length };
}
async function runCreate(cmds) {
  const results = (await runList(cmds)).results.map(markExisting);
  return { ok: results.every(r => r.code === 0 || r.exists), results };
}
async function ensureEnv(lab, auto) {
  const env = lab.initial_environment || {}, declared = !!(env.required || env.required_checks);
  const before = await envStatus(env.required, env.required_checks);
  const reply = (extra, st = before) => ({ ok: false, created: [], results: [], context: st.context, missing: st.missing.filter(m => !m.manual), manual: st.missing.filter(m => m.manual), ...extra });
  if (!before.cluster) return reply({ reason: 'cluster' });
  const todo = before.missing.filter(m => !m.manual);
  if (declared && !todo.length) return reply({ ok: true });
  if (auto && before.context !== AUTO_CONTEXT) return reply({ reason: 'context' });
  for (const ns of before.terminating) await runBash(`kubectl wait --for=delete ${shq('namespace/' + ns)} --timeout=180s </dev/null`, 200000);
  const run = await runCreate(env.setup_commands);
  if (!declared) return reply({ ok: run.ok, results: run.results, reason: run.ok ? undefined : 'setup' });
  const after = await envStatus(env.required, env.required_checks);
  const left = new Set(after.missing.map(m => objKey(m.ns, m.name)));
  const ok = after.cluster && !after.missing.some(m => !m.manual);
  return reply({ ok, reason: ok ? undefined : after.cluster ? 'setup' : 'cluster', results: run.results, created: todo.filter(m => !left.has(objKey(m.ns, m.name))) }, after);
}
// setup / cleanup / fault injection of one lab never overlap (two tabs, quick clicks)
const labQueue = new Map();
function inLabQueue(file, fn) {
  const p = (labQueue.get(file) || Promise.resolve()).then(fn);
  labQueue.set(file, p.catch(() => {}));
  return p;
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
      const { file, kind, taskId, auto } = await readBody(req);
      const lab = loadLab(file);
      const task = (lab.tasks || []).find(t => String(t.id) === String(taskId));
      if (kind === 'env') return send(res, 200, await envStatus(lab.initial_environment?.required, lab.initial_environment?.required_checks));
      if (kind === 'setup') return send(res, 200, await inLabQueue(file, () => ensureEnv(lab, auto === true)));
      if (kind === 'cleanup') return send(res, 200, await inLabQueue(file, () => runList(lab.cleanup_commands)));
      if (kind === 'pre' && task) return send(res, 200, await inLabQueue(file, async () => {
        // the fault is injected into things the user built in earlier tasks: say so when they are not there
        if (task.pre_requires) {
          const s = await envStatus(task.pre_requires);
          if (!s.cluster) return { ok: false, reason: 'cluster', results: [] };
          if (s.missing.length) return { ok: false, reason: 'needs', missing: s.missing, results: [] };
        }
        return runCreate(task.pre_task_commands);
      }));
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
