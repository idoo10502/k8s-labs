// ---------- terminal ----------
const term = new Terminal({
  cursorBlink: true, fontSize: 15, lineHeight: 1.15, scrollback: 5000, minimumContrastRatio: 4.5,
  fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
  theme: { background: '#0a0d12', foreground: '#f0f3f6', cursor: '#58a6ff', selectionBackground: '#264f78',
    black: '#484f58', red: '#ff7b72', green: '#56d364', yellow: '#e3b341', blue: '#79c0ff', magenta: '#d2a8ff', cyan: '#56d4dd', white: '#e6edf3',
    brightBlack: '#8b949e', brightRed: '#ffa198', brightGreen: '#7ee787', brightYellow: '#f2cc60', brightBlue: '#a5d6ff', brightMagenta: '#e2c5ff', brightCyan: '#87deea', brightWhite: '#ffffff' },
});
const fit = new FitAddon.FitAddon();
term.loadAddon(fit);
term.open(document.getElementById('terminal'));
// wide mode: long kubectl/yaml lines don't wrap, the terminal scrolls sideways instead
const WIDE_COLS = 220;
let wide = localStorage.getItem('k8s:wide') === '1';
function fitTerm() {
  try { fit.fit(); } catch (_) {}
  if (wide && term.cols < WIDE_COLS) term.resize(WIDE_COLS, term.rows);
  document.getElementById('terminal').classList.toggle('wide', wide);
  sendResize();
}
// text of the last command's output (between the last two prompts), for the copy button
function lastOutput() {
  const b = term.buffer.active, lines = [];
  for (let y = 0; y <= b.length - 1; y++) {
    const l = b.getLine(y), txt = l ? l.translateToString(true) : '';
    if (l?.isWrapped && lines.length) lines[lines.length - 1] += txt; else lines.push(txt); // join soft-wrapped rows
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const isPrompt = l => /[$#]\s*$/.test(l);
  let end = lines.length - 1; if (isPrompt(lines[end] || '')) end--;
  if (/^\S+@\S+ (MINGW|MSYS|UCRT|CLANG)/.test(lines[end] || '')) end--;
  let start = end; while (start >= 0 && !/[$#] \S/.test(lines[start])) start--;
  return lines.slice(Math.max(0, start), end + 1).join('\n').trim();
}
let ws;
function connect() {
  if (ws) try { ws.close(); } catch (_) {}
  term.reset();
  ws = new WebSocket(`ws://${location.host}/term`);
  ws.onopen = () => { fitTerm(); term.focus(); };
  ws.onmessage = e => term.write(e.data);
  ws.onclose = () => term.write('\r\n\x1b[33m[shell closed - click "New shell"]\x1b[0m\r\n');
}
function sendResize() { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows })); }
term.onData(d => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'input', data: d })));
// Ctrl+C copies when text is selected, Ctrl+V pastes
term.attachCustomKeyEventHandler(e => {
  if (e.type !== 'keydown') return true;
  if (e.ctrlKey && e.key === 'c' && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); return false; }
  if (e.ctrlKey && e.key === 'v') { return false; } // browser paste event handles it
  return true;
});
window.addEventListener('resize', fitTerm);
document.getElementById('reconnectBtn').onclick = connect;
const flash = (b, txt) => { const o = b.dataset.label || (b.dataset.label = b.textContent); b.textContent = txt; setTimeout(() => (b.textContent = o), 1400); };
document.getElementById('termCopyBtn').onclick = e => {
  const btn = e.currentTarget, txt = term.hasSelection() ? term.getSelection() : lastOutput();
  if (!txt) return flash(btn, 'אין מה להעתיק');
  navigator.clipboard.writeText(txt).then(() => flash(btn, '✓ הועתק'));
};
const wideBtn = document.getElementById('wideBtn');
const syncWide = () => { wideBtn.classList.toggle('on', wide); wideBtn.title = wide ? 'שורות ארוכות נגללות הצידה. לחץ כדי לחזור לשבירת שורות' : 'שורות ארוכות נשברות. לחץ כדי לגלול הצידה במקום'; };
wideBtn.onclick = () => { wide = !wide; localStorage.setItem('k8s:wide', wide ? '1' : '0'); syncWide(); fitTerm(); term.focus(); };
syncWide();
function typeInTerminal(text) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', data: text }));
  term.focus();
}
connect();

// draggable divider
(() => {
  const div = document.getElementById('divider'), left = document.getElementById('termPane');
  let drag = false;
  div.onmousedown = () => { drag = true; document.body.style.userSelect = 'none'; };
  window.onmouseup = () => { if (drag) { drag = false; document.body.style.userSelect = ''; fitTerm(); } };
  window.onmousemove = e => { if (drag) left.style.width = Math.min(Math.max(e.clientX, 300), window.innerWidth - 320) + 'px'; };
})();

// ---------- state ----------
const $ = id => document.getElementById(id);
const hintBody = h => {
  const [txt, sk] = String(h).split(/\n?שלד:\n/);
  let html = txt.trim() ? `<span dir="auto">${esc(txt.trim())}</span>` : '';
  if (sk) html += `<div class="skelHead">🦴 שלד לכתיבה: השלם את ה-<code>___</code> <button class="skelCopy" type="button">📋 העתק</button></div><pre class="skel" dir="ltr">${esc(sk.replace(/\s+$/, '')).replace(/___/g, '<span class="blank">___</span>')}</pre>`;
  return html;
};
document.addEventListener('click', e => {
  const b = e.target.closest('.skelCopy'); if (!b) return;
  const pre = b.closest('.hint').querySelector('.skel');
  navigator.clipboard.writeText(pre.textContent).then(() => { b.textContent = '✓ הועתק'; setTimeout(() => b.textContent = '📋 העתק', 1500); });
});
// inline code with its own copy button (LTR, isolated from the Hebrew around it)
const codeCopy = txt => `<span class="cc"><code dir="ltr">${esc(txt)}</code><button type="button" class="cp" data-copy="${esc(txt)}" title="העתק">📋</button></span>`;
// every <pre> in the task pane / output gets a copy button and scrolls sideways instead of wrapping
function addCopyButtons(root) {
  (root || document).querySelectorAll('#taskPane pre:not(.skel), #output pre').forEach(pre => {
    if (pre.parentElement.classList.contains('pw')) return;
    const w = document.createElement('div'); w.className = 'pw'; pre.replaceWith(w); w.append(pre);
    w.insertAdjacentHTML('afterbegin', '<button type="button" class="cp pcp" title="העתק">📋 Copy</button>');
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.cp'); if (!b) return;
  e.stopPropagation();
  const txt = b.dataset.copy ?? b.parentElement.querySelector('pre, code')?.innerText ?? '';
  navigator.clipboard.writeText(txt.replace(/^\$ /, '')).then(() => flash(b, '✓'));
}, true);
new MutationObserver(() => addCopyButtons()).observe(document.getElementById('taskPane'), { childList: true, subtree: true });
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PHASES = { Inspection: 'בדיקה', Imperative: 'פקודות', Declarative: 'קבצי YAML', Troubleshooting: 'פתרון תקלות' };
let labFile, lab, st;
const key = () => 'k8slab:' + labFile;
const load = () => (st = JSON.parse(localStorage.getItem(key()) || '{"done":{},"pre":{},"current":0}'));
const save = () => localStorage.setItem(key(), JSON.stringify(st));

async function api(pathname, body) {
  const r = await fetch(pathname, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  return r.json();
}

// ---------- labs ----------
let labsInfo = [];
async function init() {
  labsInfo = await api('/api/labs');
  $('labSelect').innerHTML = labsInfo.map(l => `<option value="${esc(l.file)}">${esc(l.title || l.file)}</option>`).join('');
  $('labSelect').onchange = () => { const i = steps.findIndex(x => x.lab === $('labSelect').value); i >= 0 ? goStep(i) : (showLabView(), openLab($('labSelect').value)); };
  await initPath();
  const h = /step=(\d+)(?:&task=(\d+))?/.exec(location.hash);
  if (steps.length && h) return goStep(+h[1] - 1, h[2] ? +h[2] - 1 : undefined);
  if (steps.length) { const r = getResume(); return goStep(r.step, r.task); }
  const last = localStorage.getItem('k8slab:last');
  openLab(labsInfo.some(l => l.file === last) ? last : labsInfo[0]?.file);
}
async function openLab(file, task) {
  if (!file) { $('taskCard').innerHTML = '<p>לא נמצאו קובצי מעבדה (lab*.yaml) בתיקייה.</p>'; return; }
  labFile = file; localStorage.setItem('k8slab:last', file); $('labSelect').value = file;
  lab = await api('/api/lab?file=' + encodeURIComponent(file));
  load(); loadExam();
  $('output').innerHTML = '';
  renderHeader(); renderEnv(); showTask(task ?? st.current ?? 0); renderModuleBanner();
  if (envJobs.has(file)) return; // an injected-fault task already started it
  if (st.cleaned) envNote('off', 'הסביבה נוקתה. כדי לתרגל שוב, לחץ "הקמת סביבה".');
  else if (labFinished()) envNote('off', 'המעבדה הושלמה, אז הסביבה לא מוקמת לבד. כדי לתרגל שוב, לחץ "הקמת סביבה".');
  else ensureEnv({ auto: true });
}
const labFinished = () => (lab.tasks || []).filter(t => !t.optional).every(t => st.done[t.id]);

// ---------- lab environment: created automatically when a lab opens ----------
const envReady = new Set(), envDeclined = new Set(), envJobs = new Map(), envLast = new Map();
const objList = a => a.map(m => `<code dir="ltr" style="display:block;text-align:left">${esc((m.ns ? m.ns + ': ' : '') + m.name)}</code>`).join('');
const manualNote = a => (a || []).map(m => `<div dir="auto">⚠ ${esc(m.name)}: ${esc(m.help || 'חסר')}</div>`).join('');
function envNote(kind, html) {
  const el = $('envStatus'); if (!el) return;
  envLast.set(labFile, [kind, html]); // survives a redraw of the lab header
  el.className = 'banner ' + ({ ok: 'pass', warn: 'warn', bad: 'fail' }[kind] || '');
  el.innerHTML = html;
  const busy = kind === 'busy';
  $('setupBtn').disabled = $('cleanupBtn').disabled = busy;
  $('setupBtn').textContent = kind === 'ok' ? '↻ בדוק את הסביבה שוב' : '▶ הקמת סביבה';
}
// auto = nobody clicked: only in the minikube context, and big installs can be cancelled first
function ensureEnv(opt = {}) {
  const file = labFile;
  if (!envJobs.has(file)) envJobs.set(file, runEnsure(file, lab, opt).finally(() => envJobs.delete(file)));
  return envJobs.get(file);
}
async function runEnsure(file, theLab, { auto }) {
  const here = () => labFile === file;
  const show = (kind, html) => here() && envNote(kind, html);
  show('busy', '⏳ בודק שכל מה שהמעבדה צריכה קיים, ויוצר את מה שחסר... (עד כמה דקות בפעם הראשונה)');
  let r;
  try {
    if (auto && theLab.initial_environment?.heavy) {
      const s = await api('/api/run', { file, kind: 'env' });
      if (s.cluster && s.missing.some(m => !m.manual) && !(await heavyCountdown(file, theLab))) {
        envDeclined.add(file);
        show('off', 'ההתקנה בוטלה. כשתרצה להתחיל, לחץ "הקמת סביבה".');
        return { ok: false, created: [] };
      }
      show('busy', '⏳ מתקין את הסביבה... זה יכול לקחת כמה דקות.');
    }
    r = await api('/api/run', { file, kind: 'setup', auto: !!auto });
  } catch (e) { r = { ok: false, reason: 'server', created: [], results: [] }; }
  const s = here() ? st : JSON.parse(localStorage.getItem('k8slab:' + file) || '{"done":{},"pre":{},"current":0}');
  s.setup = !!r.ok;
  if (r.ok) { delete s.cleaned; envReady.add(file); envDeclined.delete(file); } else envReady.delete(file);
  // the namespace was gone, so faults injected into it earlier are gone too
  if (r.created?.some(m => m.name.startsWith('namespace/'))) s.pre = {};
  localStorage.setItem('k8slab:' + file, JSON.stringify(s));
  if (!here()) return r;
  if (!r.created) show('warn', 'האתר עודכן, אבל השרת שלו עדיין רץ בגרסה הישנה. סגור את החלון של START-LABS, פתח אותו מחדש ורענן את הדף.');
  else if (r.ok) {
    show(r.manual?.length ? 'warn' : 'ok', (r.created?.length ? `✓ הסביבה מוכנה. נוצרו עכשיו: ${objList(r.created)}` : '✓ הסביבה מוכנה, הכול קיים.') + manualNote(r.manual));
  } else if (r.reason === 'cluster') show('bad', '✗ אין חיבור לקלאסטר, אז הסביבה לא הוקמה. פתח את Docker Desktop, הרץ בטרמינל <code dir="ltr">minikube start</code>, ואז לחץ "הקמת סביבה".');
  else if (r.reason === 'context') show('warn', `kubectl מחובר עכשיו ל-<code dir="ltr">${esc(r.context || '?')}</code> ולא ל-minikube, אז לא יצרתי בו כלום לבד. חסר: ${objList(r.missing)}כדי לחזור: <code dir="ltr">kubectl config use-context minikube</code>, ואז לחץ "הקמת סביבה".`);
  else if (r.reason === 'server') show('bad', '✗ אין תשובה מהאתר. ודא שהחלון של START-LABS פתוח, ואז רענן את הדף.');
  else show('bad', `✗ הסביבה לא הוקמה במלואה.${r.missing?.length ? ' עדיין חסר: ' + objList(r.missing) : ''}${manualNote(r.manual)}<div>הפרטים למטה. אפשר ללחוץ "הקמת סביבה" כדי לנסות שוב.</div>`);
  if (r.results?.length) resultBox('הקמת סביבה', r, r.ok);
  return r;
}
function heavyCountdown(file, theLab) {
  return new Promise(resolve => {
    let left = 15;
    const stop = v => { clearInterval(timer); resolve(v); };
    const draw = () => {
      if (labFile !== file || !$('envStatus')) return stop(false);
      envNote('busy', `⏳ המעבדה מתקינה <b>${esc(theLab.initial_environment.heavy)}</b> (כבד, כמה דקות). ההתקנה מתחילה בעוד ${left} שניות. <button class="mini" id="envGo">התחל עכשיו</button> <button class="mini" id="envNo">לא עכשיו</button>`);
      $('envGo').onclick = () => stop(true); $('envNo').onclick = () => stop(false);
    };
    const timer = setInterval(() => { if (--left <= 0) stop(true); else draw(); }, 1000);
    draw();
  });
}
function renderHeader() {
  const m = steps.find(x => x.kind === 'lab' && x.lab === labFile)?.m;
  const vids = (m?.videos || []).map(v => `<a href="#" class="chip" data-vid="${esc(v.id)}" title="חזרה לסרטון">▶ ${esc(v.title)}</a>`).join('');
  const n = (lab.tasks || []).length, solo = (lab.tasks || []).filter(t => st.done[t.id] && !st.help?.[t.id]).length;
  $('labHeader').innerHTML = `<h1 dir="auto">${esc(lab.title)}</h1>
    <div class="meta">${esc(lab.difficulty || '')} · ${esc(lab.estimated_time_minutes || '?')} דק' · ${n} משימות${solo ? ` · ⭐ ${solo} בלי עזרה` : ''}${(b => b != null ? ` · 🎓 שיא במבחן: ${b}%` : '')(JSON.parse(localStorage.getItem('k8sexam:best') || '{}')[labFile])}</div>
    ${vids ? `<div class="chips">${vids}</div>` : ''}
    ${inExam() ? `<div id="examBar"><span>🎓 מצב מבחן</span><span id="examTime" dir="ltr"></span>
      <button id="examSubmit" class="primary">🏁 הגש מבחן</button><button id="examQuit" class="ghost">יציאה בלי הגשה</button></div>` : ''}`;
  if (inExam()) { $('examSubmit').onclick = () => submitExam(); $('examQuit').onclick = () => { if (confirm('לצאת ממצב מבחן בלי ציון?')) endExam(); }; tickExam(); }
  $('labHeader').querySelectorAll('[data-vid]').forEach(a => (a.onclick = e => {
    e.preventDefault(); const i = steps.findIndex(x => x.kind === 'video' && x.video.id === a.dataset.vid); if (i >= 0) goStep(i);
  }));
}
function renderEnv() {
  const env = lab.initial_environment || {};
  const helpers = lab.helpers ? `<details><summary>עזרים</summary><pre dir="ltr">${esc(typeof lab.helpers === 'string' ? lab.helpers : JSON.stringify(lab.helpers, null, 2))}</pre></details>` : '';
  $('envBox').innerHTML = `
    <p dir="auto">${esc(env.description || '')}</p>
    <div id="envStatus" class="hidden" dir="rtl" role="status"></div>
    <div class="row">
      <button id="setupBtn" class="primary">▶ הקמת סביבה</button>
      <button id="cleanupBtn">🧹 ניקוי בסוף</button>
      <button id="resetBtn" class="ghost">איפוס התקדמות</button>
      <button id="examBtn" title="כל המשימות נגד שעון, בלי רמזים ובלי בדיקות, ציון בסוף (כמו CKA)">🎓 מצב מבחן</button>
    </div>
    <details><summary>💡 טיפים לטרמינל</summary><ul class="tips">
      <li>התיקייה של הטרמינל: ${codeCopy('~/Downloads/k8s-labs/workspace')} קבצים שתיצור יופיעו שם.
        <br>לחזור אליה מכל מקום: ${codeCopy('cd ~/Downloads/k8s-labs/workspace')}
        <br>אותה תיקייה ב-Windows (סייר הקבצים): ${codeCopy('%USERPROFILE%\\Downloads\\k8s-labs\\workspace')}</li>
      <li>לפתוח קובץ לעריכה: <code dir="ltr">notepad FILE.yaml</code> (שמור ב-Ctrl+S וסגור).</li>
      <li>העתקה: סמן טקסט ו-Ctrl+C. הדבקה: Ctrl+V. לעצור פקודה שרצה: Ctrl+C בלי סימון.</li>
      <li>קיצורים (כשהפוקוס לא בטרמינל): Ctrl+Enter = בדיקה, 1-4 = בחירת תשובה, Alt+→ / Alt+← = משימה קודמת / הבאה.</li>
      <li>👀 בדיקה חיה: בודקת לבד כל 15 שניות בזמן שאתה עובד בטרמינל, וחוגגת כשהמשימה עוברת.</li>
    </ul></details>
    <details><summary>פקודות ההקמה</summary><pre dir="ltr">${esc((env.setup_commands || []).join('\n'))}</pre></details>
    ${helpers}`;
  $('setupBtn').onclick = () => ensureEnv();
  if (envLast.has(labFile)) envNote(...envLast.get(labFile));
  $('cleanupBtn').onclick = async () => {
    if (!confirm('למחוק את כל המשאבים של המעבדה?')) return;
    const file = labFile;
    envNote('busy', '⏳ מנקה...');
    await runWithOutput('ניקוי', { kind: 'cleanup' });
    envReady.delete(file);
    if (labFile !== file) return;
    st.setup = false; st.cleaned = true; st.pre = {}; save();
    envNote('off', 'הסביבה נוקתה. כדי לתרגל שוב, לחץ "הקמת סביבה".');
  };
  $('examBtn').onclick = startExam;
  $('examBtn').disabled = inExam();
  $('resetBtn').onclick = () => { if (confirm('לאפס את ההתקדמות במעבדה הזו?')) { localStorage.removeItem(key()); load(); renderEnv(); showTask(0); ensureEnv({ auto: true }); } };
}

// ---------- tasks ----------
// theory question (pick an answer) vs cluster task (type commands in the terminal)
const taskKind = t => t.type === 'multiple_choice' ? 'mc' : t.validation_script ? 'cluster' : 'manual';
const KIND_LABEL = {
  mc: '🧠 שאלת הבנה: בוחרים תשובה. לא צריך את הטרמינל.',
  cluster: '⌨️ משימת קלאסטר: מקלידים פקודות בטרמינל משמאל, ואז לוחצים "בדיקה".',
  manual: '⌨️ משימת טרמינל: מבצעים בטרמינל. אין בדיקה אוטומטית, עוברים הלאה כשסיימת.',
};
const lastCheck = {};
function renderTaskBar() {
  const bar = $('taskBar'), tasks = lab?.tasks || [];
  if (!tasks.length) return bar.classList.add('hidden');
  const i = st.current || 0, t = tasks[i], k = taskKind(t), ex = inExam();
  const status = st.done[t.id] ? '<span class="sOk">✓ הושלם</span>' : lastCheck[t.id] === 'fail' ? '<span class="sFail">✗ הבדיקה האחרונה נכשלה</span>' : '<span class="sTodo">○ לא הושלם</span>';
  const doneN = tasks.filter(x => st.done[x.id]).length;
  bar.classList.remove('hidden');
  bar.innerHTML = `<span class="tbKind ${k}">${k === 'mc' ? '🧠 הבנה' : '⌨️ קלאסטר'}</span>
    <b>משימה ${i + 1} מתוך ${tasks.length}</b>${status}<span class="meta">${doneN}/${tasks.length} הושלמו</span>
    <span class="tbBtns">${ex ? '' : `${$('checkBtn') ? `<button class="primary" data-proxy="checkBtn" ${st.done[t.id] ? 'disabled' : ''}>${st.done[t.id] ? '✓ נבדק ועבר' : k === 'mc' ? 'בדוק תשובה' : '✔ בדיקה'}</button>` : ''}
      <button data-proxy="hintBtn" ${$('hintBtn')?.disabled ? 'disabled' : ''}>💡 רמז</button><button data-proxy="solBtn">🔑 פתרון</button>`}
      <button class="mini" data-proxy="prevBtn" title="משימה קודמת" ${i === 0 ? 'disabled' : ''}>→</button><button class="mini" data-proxy="nextBtn" title="משימה הבאה" ${i === tasks.length - 1 ? 'disabled' : ''}>←</button></span>`;
  bar.querySelectorAll('[data-proxy]').forEach(b => (b.onclick = e => {
    e.stopPropagation(); const target = $(b.dataset.proxy); if (!target) return;
    target.click();
    if (/hintBtn|solBtn/.test(b.dataset.proxy)) setTimeout(() => (b.dataset.proxy === 'hintBtn' ? $('hints') : $('sol'))?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
    if (b.dataset.proxy === 'checkBtn') $('result')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }));
}
function renderNav() {
  const tasks = lab.tasks || [];
  $('taskNav').innerHTML = tasks.map((t, i) =>
    inExam() ? `<button class="dot ${examAnswered(t) ? 'answered' : ''} ${i === st.current ? 'cur' : ''}" data-i="${i}">${esc(t.id)}</button>` :
    `<button class="dot k-${taskKind(t)} ${st.done[t.id] ? 'done' : ''} ${st.done[t.id] && !st.help?.[t.id] ? 'star' : ''} ${i === st.current ? 'cur' : ''}" data-i="${i}" title="${taskKind(t) === 'mc' ? '🧠 שאלת הבנה' : '⌨️ משימת קלאסטר'} · ${esc(PHASES[t.phase] || t.phase)}${st.done[t.id] && !st.help?.[t.id] ? ' · ⭐ בלי עזרה' : ''}">${esc(t.id)}</button>`).join('');
  $('taskNav').insertAdjacentHTML('beforeend', inExam() ? '' : '<span class="navLegend"><i class="lg mc"></i>שאלת הבנה <i class="lg cluster"></i>משימת קלאסטר</span>');
  $('taskNav').querySelectorAll('.dot').forEach(b => (b.onclick = () => showTask(+b.dataset.i)));
  const n = tasks.filter(t => st.done[t.id]).length;
  $('progressFill').style.width = (tasks.length ? (100 * n) / tasks.length : 0) + '%';
  $('progressText').textContent = `${n}/${tasks.length}`;
}
function solutionHtml(sol) {
  const lines = String(sol || '').replace(/\s+$/, '').split('\n');
  const isCmd = l => /^\s*(kubectl|minikube|helm|docker|curl|echo|export|base64|openssl|notepad|for|sed)\b/.test(l);
  return `<div class="sol" dir="ltr">${lines.map(l =>
    isCmd(l) ? `<div class="cmd"><code>${esc(l)}</code><button class="mini" data-cmd="${esc(l.trim())}" title="הקלד בטרמינל">⌨</button></div>`
             : `<div><code>${esc(l) || '&nbsp;'}</code></div>`).join('')}</div>
    <button class="mini copyAll">העתק הכל</button>`;
}
async function showTask(i) {
  stopLive?.();
  const tasks = lab.tasks || [];
  if (!tasks.length) return;
  i = Math.max(0, Math.min(i, tasks.length - 1));
  st.current = i; save(); renderNav(); saveResume(); renderPath();
  const t = tasks[i];
  const done = st.done[t.id];
  const specs = t.specs ? `<ul class="specs" dir="ltr">${t.specs.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
  const opts = t.type === 'multiple_choice' && t.options ? `<div class="opts">${t.options.map((o, k) =>
    `<label dir="auto"><input type="radio" name="mc" value="${k}"> ${esc(o)}</label>`).join('')}</div>` : '';
  const action = t.type === 'multiple_choice'
    ? `<button id="checkBtn" class="primary">בדוק תשובה</button>`
    : t.validation_script ? `<button id="checkBtn" class="primary">✔ בדיקה</button><button id="liveBtn" class="ghost" title="בודק לבד כל 15 שניות עד שהמשימה עוברת">👀 בדיקה חיה</button>` : '';
  const hints = t.hints || (t.hint ? [t.hint] : []);
  let shown = 0;
  const hintLabel = k => !hints.length ? '💡 אין רמז' : hints.length === 1 ? '💡 רמז' : (k < hints.length ? `💡 רמז ${k + 1}/${hints.length}` : '💡 רמזים');
  const learn = t.learn ? `<details class="learn" open><summary>📘 מה צריך לדעת</summary><div dir="auto">${esc(t.learn)}</div></details>` : '';
  const vidBtn = t.video ? `<button id="vidBtn" class="ghost" title="קטע רלוונטי בסרטון">📺 בסרטון</button>` : '';
  const ex = inExam();
  const pre = t.pre_task_commands ? `<div class="banner warn">⚠ במשימה הזו מוזרקת תקלה אוטומטית. <button class="mini" id="rePre">הזרק שוב</button></div>` : '';
  const k = taskKind(t);
  $('taskCard').className = 'kind-' + k;
  $('taskCard').innerHTML = `
    <div class="kindBanner ${k}">${KIND_LABEL[k]}</div>
    <div class="tags"><span class="phase ${esc(t.phase)}">${esc(PHASES[t.phase] || t.phase)}</span>
      <span>משימה ${i + 1} מתוך ${tasks.length}</span>${t.optional ? '<span class="opt">בונוס</span>' : ''}
      ${done ? '<span class="ok">✓ הושלם</span>' : ''}</div>
    ${pre}
    <h2 dir="auto">${esc(t.question)}</h2>
    ${specs}${opts}
    ${ex ? '' : learn}
    ${ex ? `<div class="row">${t.type === 'multiple_choice' ? '<button id="examSave" class="primary">💾 שמור תשובה</button>' : '<span class="meta">🎓 במבחן אין בדיקה עכשיו. המשימה תיבדק כשתגיש.</span>'}</div>`
      : `<div class="row">${action}
      <button id="hintBtn">${hintLabel(0)}</button><button id="solBtn">🔑 פתרון</button>${vidBtn}</div>`}
    <div id="result"></div>
    <div id="hints"></div>
    <div id="solGate" class="hidden banner warn">עוד לא ניסית רמז. כדאי לנסות קודם, כך לומדים יותר. <button class="mini" id="solAnyway">הצג פתרון בכל זאת</button></div>
    <div id="sol" class="hidden">${ex ? '' : solutionHtml(t.solution)}</div>
    <div class="row nav"><button id="prevBtn" ${i === 0 ? 'disabled' : ''}>→ הקודמת</button>
      <button id="nextBtn" ${i === tasks.length - 1 ? 'disabled' : ''}>הבאה ←</button></div>`;
  const showHint = () => {
    if (shown >= hints.length) return;
    $('hints').insertAdjacentHTML('beforeend', `<div class="hint"><b>💡 רמז${hints.length > 1 ? ' ' + (shown + 1) : ''}:</b> ${hintBody(hints[shown])}</div>`);
    shown++; $('hintBtn').textContent = hintLabel(shown);
    if (!st.done[t.id]) { st.help = st.help || {}; st.help[t.id] = st.help[t.id] === 'sol' ? 'sol' : 'hint'; save(); }
  };
  $('prevBtn').onclick = () => showTask(i - 1);
  $('nextBtn').onclick = () => showTask(i + 1);
  if (t.pre_task_commands && !st.pre[t.id] && !done) runPre(t);
  if (ex) {
    if ($('rePre')) $('rePre').onclick = () => runPre(t, true);
    const a = exam.mc[t.id]; if (a != null) { const r = document.querySelectorAll('input[name=mc]')[a]; if (r) r.checked = true; }
    if ($('examSave')) $('examSave').onclick = () => {
      const sel = document.querySelector('input[name=mc]:checked');
      if (!sel) return shake($('examSave'));
      exam.mc[t.id] = +sel.value; saveExam(); renderNav(); toast('💾 התשובה נשמרה');
      const next = tasks.findIndex((x, k) => k > i && !examAnswered(x)); if (next >= 0) setTimeout(() => showTask(next), 400);
    };
    renderTaskBar(); return;
  }
  $('hintBtn').disabled = !hints.length;
  $('hintBtn').onclick = () => {
    const hidden = $('hints').classList.contains('hidden');
    $('hints').classList.remove('hidden'); $('sol').classList.add('hidden'); $('solGate').classList.add('hidden');
    if (!hidden && shown >= hints.length) { $('hints').classList.add('hidden'); return; }
    if (!hidden || !shown) showHint();
  };
  const showSol = () => { $('solGate').classList.add('hidden'); $('hints').classList.add('hidden'); $('sol').classList.remove('hidden');
    if (!st.done[t.id]) { st.help = st.help || {}; st.help[t.id] = 'sol'; save(); } };
  $('solBtn').onclick = () => {
    if (!$('sol').classList.contains('hidden')) return $('sol').classList.add('hidden');
    if (!st.done[t.id] && !shown && hints.length) return $('solGate').classList.remove('hidden');
    showSol();
  };
  $('solAnyway').onclick = showSol;
  // an open hint/solution closes when clicking anything else in the task card
  $('taskCard').onclick = e => {
    if (e.target.closest('#hints, #sol, #solGate, #hintBtn, #solBtn')) return;
    $('hints').classList.add('hidden'); $('sol').classList.add('hidden'); $('solGate').classList.add('hidden');
  };
  if ($('liveBtn')) $('liveBtn').onclick = () => toggleLive(t);
  stopLive();
  if ($('vidBtn')) $('vidBtn').onclick = () => openClip(t.video);
  $('taskCard').querySelectorAll('[data-cmd]').forEach(b => (b.onclick = () => typeInTerminal(b.dataset.cmd)));
  $('taskCard').querySelector('.copyAll').onclick = () => navigator.clipboard.writeText(String(t.solution || ''));
  if ($('rePre')) $('rePre').onclick = () => runPre(t, true);
  if ($('checkBtn')) $('checkBtn').onclick = () => check(t);
  if (done) lockChecked(t);
  renderTaskBar();
}
async function runPre(t, force) {
  const file = labFile;
  if (!envReady.has(file)) {
    if (!force && (st.cleaned || envDeclined.has(file))) return;
    if (!(await ensureEnv({ auto: !force })).ok) return;
    if (labFile !== file || lab.tasks[st.current]?.id !== t.id) return; // user moved on meanwhile
  }
  const r = await runWithOutput(`הזרקת תקלה למשימה ${t.id}`, { kind: 'pre', taskId: t.id });
  if (labFile !== file) return;
  if (r.reason === 'needs') return note(`התקלה במשימה ${t.id} עוד לא הוזרקה, כי היא מתבססת על מה שבונים במשימות קודמות. חסר: ${r.missing.map(m => (m.ns ? m.ns + ': ' : '') + m.name).join(', ')}. השלם אותן ואז לחץ "הזרק שוב".`, 'warn');
  if (r.ok) { st.pre[t.id] = true; save(); }
}
async function check(t, retried) {
  if (st.done[t.id] && !inExam()) return;
  const res = $('result');
  if (t.type === 'multiple_choice') {
    const sel = document.querySelector('input[name=mc]:checked');
    if (!sel) { res.innerHTML = '<div class="banner warn">בחר תשובה</div>'; return; }
    const ok = t.options[+sel.value] === t.correct_answer;
    const lbl = sel.closest('label');
    document.querySelectorAll('.opts label').forEach(l => l.classList.remove('right', 'wrong'));
    lbl.classList.add(ok ? 'right' : 'wrong');
    if (!ok) { sel.checked = false; lbl.querySelector('input').disabled = true; }
    lastCheck[t.id] = ok ? 'pass' : 'fail'; renderTaskBar();
    res.innerHTML = ok ? '<div class="banner pass">✓ נכון!</div>' : '<div class="banner fail">✗ לא נכון, נסה תשובה אחרת (או פתח רמז)</div>';
    ok ? (celebrate($('checkBtn')), pass(t)) : shake($('checkBtn'));
    return;
  }
  res.innerHTML = '<div class="banner">⏳ בודק... (עד כמה דקות במשימות עם rollout)</div>';
  const btn = $('checkBtn'); if (btn) btn.disabled = true;
  let r;
  try { r = await api('/api/run', { file: labFile, kind: 'check', taskId: t.id }); }
  catch (e) { r = { ok: false, results: [{ cmd: 'validation_script', code: -1, output: String(e) }] }; }
  if (btn) btn.disabled = false;
  if (lab.tasks[st.current] !== t) return r; // user moved to another task meanwhile
  // maybe it failed because part of the environment is missing, which is not the user's mistake: create it and check again
  if (!r.ok && !retried && !live?.envChecked && !envDeclined.has(labFile)) {
    if (live) live.envChecked = true;
    const s = await api('/api/run', { file: labFile, kind: 'env' }).catch(() => ({}));
    if (lab.tasks[st.current] !== t) return r;
    if (s.cluster && s.missing.some(m => !m.manual)) {
      res.innerHTML = '<div class="banner">⏳ חלק מהסביבה של המעבדה היה חסר. יוצר אותו ובודק שוב...</div>';
      const e = await ensureEnv({ auto: true });
      if (lab.tasks[st.current] !== t) return r;
      if (e.created?.length) return check(t, true);
    }
  }
  lastCheck[t.id] = r.ok ? 'pass' : 'fail'; renderTaskBar();
  const log = (r.results || []).map(x => `<span class="c">$ ${esc(x.cmd)}</span>  <span class="${x.code === 0 ? 'p' : 'f'}">[exit ${x.code}]</span>\n${esc(x.output)}`).join('\n') || esc(r.error || '');
  const logBox = `<details class="fullLog"><summary>📄 הצג לוג מלא של הבדיקה</summary><pre dir="ltr">${log}</pre></details>`;
  if (live && !r.ok) { res.innerHTML = `<div class="banner">👀 בדיקה חיה פועלת... עדיין לא (${new Date().toLocaleTimeString('he-IL')})</div>` + explainFail(r) + logBox; return r; }
  res.innerHTML = r.ok ? '<div class="banner pass">✓ עבר! המשימה הושלמה</div>'
    : '<div class="banner fail">✗ עדיין לא. הנה מה שחסר:</div>' + explainFail(r) + logBox;
  if (r.ok) { stopLive(); celebrate($('checkBtn')); pass(t); } else shake($('checkBtn'));
  return r;
}
// ---------- failure explanation ----------
function explainCond(c) {
  let m;
  if ((m = /rollout status (\S+)/.exec(c))) return `${m[1]} עדיין לא מוכן: הוא לא קיים, או שה-Pods שלו לא עלו (בדוק get pods ו-describe).`;
  if ((m = /wait (?:--for=condition=(\w+) )?(\S+)(?:.*--for=condition=(\w+))?/.exec(c)) && /\bwait\b/.test(c)) return `${m[2]} לא הגיע למצב ${m[1] || m[3] || 'Ready'} בזמן. בדוק kubectl describe ותסתכל ב-Events.`;
  if ((m = /get endpoints (\S+)/.exec(c))) return `ל-Service ${m[1]} אין את ה-Endpoints הנכונים: בדוק selector, labels ו-targetPort.`;
  if ((m = /auth can-i (\S+) (\S+)/.exec(c))) return `בדיקת הרשאה: האם מותר ${m[1]} על ${m[2]}? התשובה לא הייתה כמו שצריך. בדוק Role ו-RoleBinding.`;
  if ((m = /get (\S+) (\S+) .*-o jsonpath='\{([^']+)\}'.*\)"?\s*(=|-eq|-ge|-gt)\s*"?([^"\]]*)"?/.exec(c))) return `השדה ${m[3]} של ${m[1]} ${m[2]} צריך להיות ${m[4] === '=' ? '' : m[4] + ' '}"${m[5].trim()}".`;
  if (/^\s*!\s*kubectl .*get/.test(c)) return 'משאב שצריך להימחק עדיין קיים.';
  if (/\b(curl|wget|nc)\b/.test(c)) return 'בקשת רשת לשירות לא החזירה את מה שציפינו. בדוק Service, פורטים ו-Endpoints.';
  if (/\bget\b/.test(c) && !/grep/.test(c)) return 'המשאב שהבדיקה מחפשת לא נמצא. בדוק שם ו-namespace.';
  if (/grep/.test(c)) return 'הפלט לא מכיל את מה שציפינו.';
  return 'התנאי הבא לא התקיים:';
}
// plain-language reading of raw kubectl / script output
function explainOutput(out) {
  const o = String(out || ''), why = [];
  let m;
  if ((m = /Error from server \(NotFound\): (\S+) "([^"]+)" not found/.exec(o))) why.push(`המשאב ${m[1]} בשם "${m[2]}" לא קיים. בדוק את השם ואת ה-namespace (-n).`);
  else if (/NotFound|not found/i.test(o)) why.push('משהו שהבדיקה חיפשה לא נמצא (שם, namespace או קובץ).');
  if (/forbidden|cannot (get|list|create|delete|watch)|^no\s*$/im.test(o)) why.push('בעיית הרשאות (Auth): המשתמש או ה-ServiceAccount לא מורשים. בדוק Role / RoleBinding.');
  if (/timed out|timeout|deadline exceeded/i.test(o)) why.push('הבדיקה חיכתה ונגמר הזמן: ה-Pod או ה-Deployment עוד לא מוכנים. נסה שוב בעוד רגע, ובדוק kubectl get pods.');
  if (/CrashLoopBackOff|Terminated|\(Error\)|ImagePullBackOff|ErrImagePull|Pending/.test(o)) why.push('יש Pod שלא רץ תקין (Error / CrashLoop / Image / Pending). הרץ kubectl describe pod ותסתכל ב-Events בסוף.');
  if (/endpoints?/i.test(o) && /<none>|no endpoints/i.test(o)) why.push('ל-Service אין Endpoints: ה-selector לא תואם ל-labels של ה-Pods, או שה-Pods לא Ready.');
  if (/connection refused|Unable to connect to the server|couldn't get current server/i.test(o)) why.push('אין חיבור לקלאסטר. ודא ש-Docker Desktop פתוח והרץ minikube start.');
  if (/No such file|cannot open/i.test(o)) why.push('קובץ שהבדיקה מחפשת לא נמצא בתיקיית workspace.');
  return why;
}
function explainFail(r) {
  const f = r?.failed, out = (r?.results || []).map(x => x.output).join('\n');
  const extra = explainOutput(out).filter((x, i, a) => a.indexOf(x) === i);
  if (!f) return extra.length ? `<div class="explain"><b>מה כנראה נכשל:</b><ul>${extra.map(x => `<li dir="auto">${esc(x)}</li>`).join('')}</ul></div>`
    : '<div class="explain">הבדיקה לא עברה, אבל לא זוהתה סיבה מוכרת. פתח את הלוג המלא למטה.</div>';
  const act = (f.actual || []).map(a => `<div class="meta">ערך בפועל: <code dir="ltr">${esc(a.value || '(ריק)')}</code></div>`).join('');
  return `<div class="explain"><b>מה נכשל (תנאי ${f.index + 1} מתוך ${f.total}):</b> <span dir="auto">${esc(explainCond(f.cond))}</span>
    ${act}${extra.length ? `<ul>${extra.map(x => `<li dir="auto">${esc(x)}</li>`).join('')}</ul>` : ''}
    <details><summary>התנאי המדויק</summary><pre dir="ltr">${esc(f.cond)}</pre></details></div>`;
}
// ---------- live check (polls until the task passes) ----------
let live = null;
function stopLive() { if (live) { clearInterval(live.timer); live = null; } const b = $('liveBtn'); if (b) { b.textContent = '👀 בדיקה חיה'; b.classList.remove('on'); } }
function toggleLive(t) {
  if (live) return stopLive();
  live = { t, busy: false, timer: setInterval(async () => {
    if (!live || live.busy || lab.tasks[st.current] !== t) return stopLive();
    live.busy = true; await check(t); if (live) live.busy = false;
  }, 15000) };
  $('liveBtn').textContent = '⏸ עצור בדיקה חיה'; $('liveBtn').classList.add('on');
  check(t);
}
// ---------- animations ----------
function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
function celebrate(el, big) {
  const r = (el || document.body).getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  const colors = ['#3fb950', '#58a6ff', '#d29922', '#f778ba', '#a371f7', '#ffa657'];
  const n = big ? 120 : 36;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i'); p.className = 'confetti';
    p.style.background = colors[i % colors.length];
    p.style.left = (big ? Math.random() * innerWidth : x) + 'px'; p.style.top = (big ? -10 : y) + 'px';
    document.body.appendChild(p);
    const ang = Math.random() * Math.PI * 2, d = big ? 0 : 60 + Math.random() * 120;
    const dx = big ? (Math.random() - .5) * 200 : Math.cos(ang) * d, dy = big ? innerHeight * (.6 + Math.random() * .5) : Math.sin(ang) * d - 60;
    p.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${dx}px,${dy + (big ? 0 : 120)}px) rotate(${720 * Math.random()}deg)`, opacity: 0 }],
      { duration: big ? 2200 + Math.random() * 1200 : 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => p.remove();
  }
}
function toast(msg) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d);
  setTimeout(() => d.classList.add('out'), 2200); setTimeout(() => d.remove(), 2700);
}
// a passed task can't be checked again; for multiple choice the right answer stays marked
function lockChecked(t) {
  const b = $('checkBtn'); if (b) { b.disabled = true; b.textContent = '✓ נבדק ועבר'; b.title = 'המשימה כבר עברה בדיקה'; }
  const l = $('liveBtn'); if (l) l.remove();
  if (t.type === 'multiple_choice') document.querySelectorAll('.opts label').forEach((lbl, k) => {
    const inp = lbl.querySelector('input'); inp.disabled = true;
    if (t.options[k] === t.correct_answer) { inp.checked = true; lbl.classList.add('right'); }
  });
}
function pass(t) {
  st.done[t.id] = true; save(); lockChecked(t); renderNav(); renderPath(); renderHeader(); renderTaskBar();
  const tasks = lab.tasks || [], req = tasks.filter(x => !x.optional);
  const solo = !st.help?.[t.id];
  const streak = +(localStorage.getItem('k8s:streak') || 0);
  const ns = solo ? streak + 1 : 0; localStorage.setItem('k8s:streak', ns);
  if (ns >= 3) toast(`🔥 ${ns} משימות ברצף בלי עזרה!`); else toast(solo ? '⭐ משימה הושלמה בלי עזרה' : '✓ משימה הושלמה');
  $('result').insertAdjacentHTML('beforeend', solo ? '<div class="meta">⭐ בלי רמזים ובלי פתרון. יפה!</div>' : '');
  if (req.every(x => st.done[x.id])) {
    const n = tasks.filter(x => st.done[x.id] && !st.help?.[x.id]).length;
    setTimeout(() => celebrate(null, true), 300);
    $('result').insertAdjacentHTML('beforeend',
      `<div class="banner pass">🎉 סיימת את כל המעבדה! ⭐ ${n}/${tasks.length} משימות בלי עזרה. אל תשכח 🧹 ניקוי בסוף.
       <button class="mini primary" onclick="goStep(curStep + 1)">לשלב הבא במסלול ←</button></div>`);
  } else {
    const next = tasks.findIndex((x, k) => k > st.current && !st.done[x.id]);
    if (next >= 0) $('result').insertAdjacentHTML('beforeend', `<button class="primary" id="goNext">למשימה ${esc(tasks[next].id)} ←</button>`);
    if ($('goNext')) { $('goNext').onclick = () => showTask(next); $('goNext').focus(); }
  }
  const tags = document.querySelector('.tags');
  if (tags && !tags.querySelector('.ok')) tags.insertAdjacentHTML('beforeend', '<span class="ok">✓ הושלם</span>');
}

// ---------- exam mode (CKA style) ----------
let exam = null, examTimer = null;
const examKey = () => 'k8sexam:' + labFile;
const inExam = () => !!exam && exam.file === labFile;
const examAnswered = t => t.type === 'multiple_choice' ? exam?.mc[t.id] != null : false;
function saveExam() { localStorage.setItem(examKey(), JSON.stringify(exam)); }
function loadExam() { try { exam = JSON.parse(localStorage.getItem(examKey()) || 'null'); } catch { exam = null; } clearInterval(examTimer); if (exam) examTimer = setInterval(tickExam, 1000); }
async function startExam() {
  const min = +lab.estimated_time_minutes || 60;
  if (!confirm(`מצב מבחן: ${min} דקות לכל המשימות, בלי רמזים, פתרונות ובדיקות. הציון יחושב כשתגיש (עובר: 66%). להתחיל?`)) return;
  const file = labFile;
  await ensureEnv({ auto: true }); // before the clock starts
  if (labFile !== file) return;
  exam = { file: labFile, end: Date.now() + min * 60000, mc: {} }; saveExam(); loadExam();
  stopLive(); $('output').innerHTML = '';
  renderHeader(); renderEnv(); showTask(0); toast('🎓 בהצלחה!');
}
function tickExam() {
  if (!inExam()) return;
  const left = Math.max(0, exam.end - Date.now()), el = $('examTime');
  if (el) { const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
    el.textContent = `⏱ ${m}:${String(s).padStart(2, '0')}`; el.classList.toggle('low', left < 5 * 60000); }
  if (!left && !exam.submitting) { toast('⏰ הזמן נגמר, מגיש...'); submitExam(true); }
}
function endExam() { localStorage.removeItem(examKey()); exam = null; clearInterval(examTimer); renderHeader(); renderEnv(); showTask(st.current || 0); }
async function submitExam(auto) {
  if (!auto && !confirm('להגיש את המבחן? כל המשימות ייבדקו עכשיו.')) return;
  exam.submitting = true; saveExam();
  const tasks = (lab.tasks || []).filter(t => !t.optional && (t.type === 'multiple_choice' || t.validation_script));
  const rows = tasks.map(t => ({ t, ok: null }));
  const draw = () => {
    const n = rows.filter(r => r.ok).length, pct = rows.length ? Math.round(100 * n / rows.length) : 0, doneAll = rows.every(r => r.ok !== null);
    $('taskCard').innerHTML = `<h2>🏁 תוצאות המבחן</h2>
      ${doneAll ? `<div class="score ${pct >= 66 ? 'sPass' : 'sFail'}">${pct}%<small>${n}/${rows.length} · ${pct >= 66 ? 'עברת! 🎉' : 'עוד לא (66% לעבור)'}</small></div>` : '<div class="banner">⏳ בודק את כל המשימות...</div>'}
      <table class="scoreTbl">${rows.map((r, k) => `<tr><td>${esc(r.t.id)}</td><td dir="auto">${esc(String(r.t.question).slice(0, 70))}…</td>
        <td>${r.ok === null ? '⏳' : r.ok ? '✅' : '❌'}</td><td>${r.ok === false ? `<button class="mini" data-k="${k}">לתרגול</button>` : ''}</td></tr>`).join('')}</table>
      ${doneAll ? '<div class="row"><button id="examClose" class="primary">חזרה לתרגול</button></div>' : ''}`;
    $('taskCard').querySelectorAll('[data-k]').forEach(b => (b.onclick = () => { const t = rows[+b.dataset.k].t; endExam(); showTask(lab.tasks.indexOf(t)); }));
    if ($('examClose')) $('examClose').onclick = () => endExam();
    return { pct, doneAll };
  };
  $('taskNav').innerHTML = ''; $('taskBar').classList.add('hidden'); draw();
  let next = 0;
  const worker = async () => { while (next < rows.length) { const r = rows[next++], t = r.t;
    if (t.type === 'multiple_choice') r.ok = exam.mc[t.id] != null && t.options[exam.mc[t.id]] === t.correct_answer;
    else { try { r.ok = !!(await api('/api/run', { file: labFile, kind: 'check', taskId: t.id })).ok; } catch { r.ok = false; } }
    if (r.ok) st.done[t.id] = true; draw(); } };
  await Promise.all([1, 2, 3, 4].map(worker));
  save(); clearInterval(examTimer);
  const { pct } = draw();
  const best = JSON.parse(localStorage.getItem('k8sexam:best') || '{}');
  if (pct > (best[labFile] ?? -1)) { best[labFile] = pct; localStorage.setItem('k8sexam:best', JSON.stringify(best)); }
  localStorage.removeItem(examKey()); exam = null; renderHeader(); renderPath(); renderNav();
  $('progressText').textContent += ` · 🎓 ${pct}%`;
  pct >= 66 ? celebrate(null, true) : shake(document.querySelector('.score'));
}

// ---------- output panel ----------
function note(msg, cls = '') { $('output').insertAdjacentHTML('afterbegin', `<div class="banner ${cls}">${esc(msg)}</div>`); }
async function runWithOutput(title, body, btn, quietOnPass) {
  if (btn) btn.disabled = true;
  const box = document.createElement('details');
  box.open = true; box.className = 'run';
  box.innerHTML = `<summary>⏳ ${esc(title)}</summary>`;
  $('output').prepend(box);
  let r;
  try { r = await api('/api/run', { file: labFile, ...body }); }
  catch (e) { r = { ok: false, results: [{ cmd: '', code: -1, output: String(e) }] }; }
  if (btn) btn.disabled = false;
  fillResult(box, title, r);
  if (r.ok && quietOnPass) box.open = false;
  return r;
}
function resultBox(title, r, closed) {
  const box = document.createElement('details');
  box.open = !closed; box.className = 'run'; box.innerHTML = '<summary></summary>';
  $('output').prepend(box); fillResult(box, title, r);
}
function fillResult(box, title, r) {
  box.querySelector('summary').textContent = `${r.ok ? '✓' : '✗'} ${title}`;
  box.classList.add(r.ok ? 'pass' : 'fail');
  box.insertAdjacentHTML('beforeend', (r.results || []).map(x =>
    `<pre dir="ltr"><span class="c">$ ${esc(x.cmd)}</span>  <span class="${x.code === 0 || x.exists ? 'p' : 'f'}">${x.exists ? '[already exists, kept]' : `[exit ${x.code}]`}</span>\n${esc(x.output)}</pre>`).join('') || `<pre>${esc(r.error || '')}</pre>`);
}

// ---------- learning path (videos -> lab, in order) ----------
let pathDoc = null, steps = [], curStep = 0;
const watched = id => localStorage.getItem('k8spath:v:' + id) === '1';
const setWatched = (id, v = true) => localStorage.setItem('k8spath:v:' + id, v ? '1' : '0');
function labProgress(file) {
  const info = labsInfo.find(l => l.file === file) || {};
  const s = JSON.parse(localStorage.getItem('k8slab:' + file) || '{"done":{}}');
  const n = Object.keys(s.done || {}).length;
  return { n, total: info.tasks || 0, req: info.required ?? info.tasks ?? 0 };
}
function stepDone(x) {
  if (x.kind === 'video') return watched(x.video.id);
  if (x.kind === 'read') return localStorage.getItem('k8spath:r:' + x.mi) === '1';
  const p = labProgress(x.lab); return p.total > 0 && p.n >= p.req;
}
const firstOpenStep = () => Math.max(0, steps.findIndex(x => !stepDone(x) && !x.video?.optional));
async function initPath() {
  try { const r = await fetch('/api/path'); if (!r.ok) throw 0; pathDoc = await r.json(); }
  catch { $('pathPane').classList.add('hidden'); $('pathToggle').classList.add('hidden'); return; }
  let mi = 0;
  for (const part of pathDoc.parts || []) for (const m of part.modules || []) {
    m.part = part.name; m.mi = mi;
    const vids = m.videos || [];
    vids.forEach((v, k) => steps.push({ kind: 'video', m, mi, video: v, k, of: vids.length }));
    if (!vids.length && !m.lab) steps.push({ kind: 'read', m, mi });
    if (m.lab) steps.push({ kind: 'lab', m, mi, lab: m.lab });
    mi++;
  }
  $('pathToggle').onclick = () => { $('pathPane').classList.toggle('hidden'); localStorage.setItem('k8spath:hide', $('pathPane').classList.contains('hidden') ? '1' : '0'); syncPathDivider(); fitTerm(); };
  if (localStorage.getItem('k8spath:hide') === '1') $('pathPane').classList.add('hidden');
  syncPathDivider(); initPathResize();
}
const syncPathDivider = () => {
  const h = $('pathPane').classList.contains('hidden');
  $('pathDivider').classList.toggle('hidden', h);
  $('pathToggle').classList.toggle('closed', h);
  $('pathToggle').textContent = h ? '☰ הצג מסלול' : '☰ הסתר מסלול';
};
function setPathWidth(w) {
  w = Math.round(Math.min(Math.max(w, 200), Math.min(800, window.innerWidth - 500)));
  $('pathPane').style.width = $('pathPane').style.minWidth = w + 'px';
  return w;
}
function initPathResize() {
  const saved = +localStorage.getItem('k8spath:width');
  if (saved) setPathWidth(saved);
  const d = $('pathDivider');
  let drag = false;
  d.addEventListener('mousedown', e => { drag = true; document.body.style.userSelect = 'none'; document.body.style.cursor = 'col-resize'; e.preventDefault(); });
  window.addEventListener('mousemove', e => { if (drag) setPathWidth(window.innerWidth - e.clientX); });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = false; document.body.style.userSelect = ''; document.body.style.cursor = '';
    localStorage.setItem('k8spath:width', parseInt($('pathPane').style.width));
    fitTerm();
  });
  d.addEventListener('dblclick', () => { localStorage.removeItem('k8spath:width'); $('pathPane').style.width = $('pathPane').style.minWidth = ''; fitTerm(); });
}
function stepStatus(x) {
  if (stepDone(x)) return 'done';
  if (x.kind === 'lab' && labProgress(x.lab).n > 0) return 'progress';
  return 'todo';
}
const stepLabel = x => x.kind === 'video' ? x.video.title : x.kind === 'read' ? 'קריאה' : (labsInfo.find(l => l.file === x.lab)?.title || x.lab);
// where the user stopped: exact path step + task inside the lab
function saveResume() {
  const x = steps[curStep];
  if (!x) return;
  const r = { step: curStep };
  if (x.kind === 'lab' && x.lab === labFile) r.task = st.current || 0;
  localStorage.setItem('k8s:resume', JSON.stringify(r));
  history.replaceState(null, '', `#step=${curStep + 1}${r.task != null ? '&task=' + (r.task + 1) : ''}`);
  renderResume();
}
function getResume() {
  try { const r = JSON.parse(localStorage.getItem('k8s:resume')); if (r && steps[r.step]) return r; } catch {}
  const c = localStorage.getItem('k8spath:cur');
  return { step: c != null && steps[+c] ? +c : firstOpenStep() };
}
function renderResume() {
  const el = $('resumeLink'); if (!el) return;
  const r = getResume(), x = steps[r.step];
  const tot = x.kind === 'lab' ? labProgress(x.lab).total : 0;
  el.innerHTML = `▶ המשך מאיפה שעצרתי: <span dir="auto">${esc(stepLabel(x))}</span>${r.task != null ? ` · משימה ${r.task + 1}${tot ? ' מתוך ' + tot : ''}` : ''}`;
}
let pathQ = '', pathF = 'all';
// collapsible parts / modules in the path sidebar (keys 'p:<part>' and 'm:<module index>')
let collapsed = (() => { try { const v = JSON.parse(localStorage.getItem('k8spath:collapsed')); return v ? new Set(v) : null; } catch { return null; } })();
const saveCollapsed = () => localStorage.setItem('k8spath:collapsed', JSON.stringify([...collapsed]));
function ensureCollapsed() {
  if (collapsed) return;
  // first time: only the part you're in is open
  const cur = steps[curStep]?.m.part;
  collapsed = new Set([...new Set(steps.map(x => x.m.part))].filter(p => p !== cur).map(p => 'p:' + p));
}
function togglePart(k) { ensureCollapsed(); collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k); saveCollapsed(); renderPath(); }
function renderPath() {
  if (!steps.length) return;
  if (!$('pathList')) {
    $('pathPane').innerHTML = `<div class="pathHead"><b>${esc(pathDoc.title || 'מסלול')}</b>
      <div class="pbar"><div id="pathFill"></div></div>
      <div class="meta" id="pathCount"></div>
      <button id="resumeLink" class="resume" type="button"></button>
      <div class="pathBtns"><button id="pathOpenAll" class="mini" type="button">▾ פתח הכל</button><button id="pathCloseAll" class="mini" type="button">◂ סגור הכל</button>
        <button id="pathHide" class="mini" type="button" title="הסתר את המסלול">⇥ הסתר</button></div>
      <div class="pathTools"><input id="pathSearch" type="search" placeholder="🔍 חיפוש שלב / מעבדה / סרטון" dir="auto">
        <select id="pathFilter"><option value="all">הכל</option><option value="done">✓ הושלם</option><option value="progress">◐ בתהליך</option><option value="todo">○ לא התחיל</option></select></div>
    </div><div id="pathList"></div>`;
    $('pathSearch').value = pathQ; $('pathFilter').value = pathF;
    $('pathSearch').oninput = e => { pathQ = e.target.value; renderPath(); };
    $('pathSearch').onkeydown = e => { if (e.key === 'Escape') { e.target.value = pathQ = ''; renderPath(); } };
    $('pathFilter').onchange = e => { pathF = e.target.value; renderPath(); };
    $('resumeLink').onclick = () => { const r = getResume(); goStep(r.step, r.task); };
    $('pathOpenAll').onclick = () => { collapsed = new Set(); saveCollapsed(); renderPath(); };
    $('pathCloseAll').onclick = () => { const cur = steps[curStep]; collapsed = new Set([...steps.map(x => 'p:' + x.m.part), ...steps.map(x => 'm:' + x.mi)]); if (cur) { collapsed.delete('p:' + cur.m.part); } saveCollapsed(); renderPath(); };
    $('pathHide').onclick = () => $('pathToggle').click();
  }
  const doneN = steps.filter(stepDone).length;
  $('pathFill').style.width = (100 * doneN) / steps.length + '%';
  $('pathCount').textContent = `${doneN}/${steps.length} שלבים הושלמו`;
  renderResume();
  const q = pathQ.trim().toLowerCase();
  ensureCollapsed();
  const filtering = !!q || pathF !== 'all'; // while searching/filtering, show every match
  const cnt = key => { const xs = steps.filter(y => key(y)); return `${xs.filter(stepDone).length}/${xs.length}`; };
  let html = '', lastPart = null, lastMi = -1, shown = 0;
  steps.forEach((x, i) => {
    const status = stepStatus(x), label = stepLabel(x);
    if (pathF !== 'all' && status !== pathF) return;
    if (q && !`${label} ${x.m.title} ${x.m.part} ${x.lab || ''}`.toLowerCase().includes(q)) return;
    shown++;
    const pc = !filtering && collapsed.has('p:' + x.m.part), mc = !filtering && collapsed.has('m:' + x.mi);
    if (x.m.part !== lastPart) {
      html += `<button type="button" class="partName fold" data-fold="p:${esc(x.m.part)}" aria-expanded="${!pc}"><span class="car">${pc ? '◂' : '▾'}</span>${esc(x.m.part)}<span class="min">${cnt(y => y.m.part === x.m.part)}</span></button>`;
      lastPart = x.m.part;
    }
    if (pc) return;
    if (x.mi !== lastMi) {
      html += `<button type="button" class="modName fold" data-fold="m:${x.mi}" aria-expanded="${!mc}"><span class="car">${mc ? '◂' : '▾'}</span>${esc(x.m.title)}<span class="min">${cnt(y => y.mi === x.mi)}</span></button>`;
      lastMi = x.mi;
    }
    if (mc) return;
    let icon, extra = '';
    if (x.kind === 'video') { icon = watched(x.video.id) ? '✓' : '▶'; extra = x.video.optional ? ' <span class="opt">רשות</span>' : (x.video.min ? ` <span class="min">${x.video.min}′</span>` : ''); }
    else if (x.kind === 'read') { icon = status === 'done' ? '✓' : '📖'; }
    else {
      const p = labProgress(x.lab); icon = status === 'done' ? '✓' : status === 'progress' ? '◐' : '🧪'; extra = ` <span class="min">${p.n}/${p.total}</span>`;
      if (i === curStep && x.lab === labFile && lab?.tasks?.length) extra += `<div class="where">📍 משימה ${(st.current || 0) + 1} מתוך ${lab.tasks.length}</div>`;
    }
    html += `<div class="step ${x.kind} ${status} ${i === curStep ? 'cur' : ''}" data-i="${i}"><span class="ic">${icon}</span><span class="lb" dir="auto">${esc(label)}</span>${extra}</div>`;
  });
  $('pathList').innerHTML = shown ? html : '<div class="meta" style="padding:10px">לא נמצאו שלבים. נקה את החיפוש או את הסינון.</div>';
  $('pathList').querySelectorAll('.step').forEach(el => (el.onclick = () => goStep(+el.dataset.i)));
  $('pathList').querySelectorAll('.fold').forEach(el => (el.onclick = () => togglePart(el.dataset.fold)));
  $('pathList').querySelector('.step.cur')?.scrollIntoView({ block: 'nearest' });
}
function moduleInfoHtml(m) {
  const about = m.about ? `<div dir="auto">${esc(m.about)}</div>` : '';
  const docs = m.docs ? `<div>📄 <a href="${esc(m.docs)}" target="_blank" rel="noopener">תיעוד רשמי</a></div>` : '';
  return about || docs ? `<div class="banner info">${about}${docs}</div>` : '';
}
function renderModuleBanner() {
  const x = steps[curStep];
  $('moduleBanner').innerHTML = x && x.kind === 'lab' && x.lab === labFile
    ? `<div class="row pathNav"><span class="meta">${esc(x.m.part)} · שלב ${curStep + 1}/${steps.length}</span>
        <span><button class="mini" ${curStep === 0 ? 'disabled' : ''} onclick="goStep(curStep - 1)">→ שלב קודם</button>
        <button class="mini" ${curStep >= steps.length - 1 ? 'disabled' : ''} onclick="goStep(curStep + 1)">שלב הבא ←</button></span></div>${moduleInfoHtml(x.m)}`
    : '';
}
function showLabView() {
  $('videoPane').classList.add('hidden'); $('videoPane').innerHTML = '';
  ['divider', 'taskPane'].forEach(id => $(id).classList.remove('hidden')); $('termPane').classList.remove('offscreen');
  setTimeout(() => { fitTerm(); }, 50);
}
function goStep(i, task) {
  if (!steps.length) return;
  curStep = Math.max(0, Math.min(i, steps.length - 1));
  localStorage.setItem('k8spath:cur', curStep);
  const x = steps[curStep];
  if (collapsed && (collapsed.delete('p:' + x.m.part) | collapsed.delete('m:' + x.mi))) saveCollapsed();
  if (x.kind === 'lab') { showLabView(); openLab(x.lab, task); }
  else { $('taskBar').classList.add('hidden'); showVideo(x); saveResume(); }
  renderPath();
}
function showVideo(x) {
  ['divider', 'taskPane'].forEach(id => $(id).classList.add('hidden')); $('termPane').classList.add('offscreen');
  const vp = $('videoPane'); vp.classList.remove('hidden');
  const m = x.m;
  const next = steps[curStep + 1];
  const nextLabel = !next ? 'סוף המסלול 🎉' : next.kind === 'lab' ? 'צפיתי, למעבדה 🧪 ←' : 'צפיתי, לסרטון הבא ←';
  let body;
  if (x.kind === 'video') {
    const v = x.video, start = v.start ? `&start=${v.start}` : '';
    const yt = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}${v.start ? '&t=' + v.start + 's' : ''}`;
    body = `<div class="vidMeta">סרטון ${x.k + 1} מתוך ${x.of}${v.min ? ` · ${v.min} דק'` : ''}${v.optional ? ' · <span class="opt">רשות</span>' : ''}</div>
      <h2 dir="ltr" class="vidTitle">${esc(v.title)}</h2>
      <div class="vidWrap"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}?rel=0&modestbranding=1${start}"
        title="${esc(v.title)}" frameborder="0" referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>
      <div class="meta">הסרטון לא נטען? <a href="${esc(yt)}" target="_blank" rel="noopener">פתח ב-YouTube ↗</a></div>`;
  } else {
    body = `<p>לנושא הזה אין סרטון. קרא את התיעוד ואז המשך.</p>`;
  }
  vp.innerHTML = `<div class="vidBox">
      <div class="meta">${esc(m.part)} · שלב ${curStep + 1}/${steps.length}</div>
      <h1 dir="auto">${esc(m.title)}</h1>
      ${moduleInfoHtml(m)}
      ${body}
      <div class="row nav">
        <button id="vPrev" ${curStep === 0 ? 'disabled' : ''}>→ הקודם</button>
        ${x.kind === 'video' ? `<button id="vMark" class="ghost">${watched(x.video.id) ? '✓ סומן כנצפה (בטל)' : 'סמן כנצפה'}</button>` : ''}
        <button id="vNext" class="primary" ${!next ? 'disabled' : ''}>${nextLabel}</button>
      </div></div>`;
  $('vPrev').onclick = () => goStep(curStep - 1);
  $('vNext').onclick = () => { x.kind === 'video' ? setWatched(x.video.id) : localStorage.setItem('k8spath:r:' + x.mi, '1'); goStep(curStep + 1); };
  if ($('vMark')) $('vMark').onclick = () => { setWatched(x.video.id, !watched(x.video.id)); showVideo(x); renderPath(); };
}

// ---------- video clip modal ----------
function openClip(v) {
  const t = Math.max(0, (v.t || 0));
  const yt = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}&t=${t}s`;
  const box = document.createElement('div');
  box.id = 'clipModal';
  box.innerHTML = `<div class="clipInner"><div class="row" style="justify-content:space-between">
      <span class="meta">קטע רלוונטי בסרטון (מתחיל בערך בדקה ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')})</span>
      <span><a href="${esc(yt)}" target="_blank" rel="noopener">פתח ב-YouTube ↗</a> <button class="mini" id="clipClose">✕ סגור</button></span></div>
    <div class="vidWrap"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}?rel=0&autoplay=1&start=${t}"
      frameborder="0" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div></div>`;
  document.body.appendChild(box);
  const close = () => box.remove();
  box.onclick = e => { if (e.target === box) close(); };
  $('clipClose').onclick = close;
}

// ---------- keyboard shortcuts (not while typing in the terminal) ----------
window.addEventListener('keydown', e => {
  if (document.activeElement?.closest?.('#terminal') || $('taskPane').classList.contains('hidden') || !lab) return;
  if (e.key === 'Escape' && $('clipModal')) return $('clipModal').remove();
  if (e.ctrlKey && e.key === 'Enter' && $('checkBtn')) { e.preventDefault(); $('checkBtn').click(); }
  if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName === 'INPUT' && document.activeElement.type === 'radio' ? '' : document.activeElement?.tagName || '')) {
    const r = document.querySelectorAll('input[name=mc]')[+e.key - 1]; if (r && !r.disabled) { r.checked = true; r.focus(); }
  }
  if (e.key === 'Enter' && !e.ctrlKey && document.activeElement?.name === 'mc' && $('checkBtn')) { e.preventDefault(); $('checkBtn').click(); }
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); showTask((st.current || 0) + 1); }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); showTask((st.current || 0) - 1); }
});

init();
