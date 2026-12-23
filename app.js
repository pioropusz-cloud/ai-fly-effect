// AI-fly Effect: screens and rules. Data comes from data/*.json and Store.
{
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = Store.progress;
let topicsOf = {};                       // built-in module id -> topics
let mods = [];                           // every module, ready to show
let view = { s: 'home' };                // what is on screen
let filter = {};                         // module id -> topic picked in "Tasks only"
let mode = {};                           // module id -> 'learn' | 'tasks'
let ask = '';                            // locked topic that was tapped
let move = { code: '', note: '', bad: false }; // the "Move progress" screen
let draft = null, warn = '', sure = false; // module editor
const CLEAN = () => ({ pick: null, val: '', checked: false, bad: false, chart: false, sub: false, step: 0, sel: '', msg: null, first: null });
let X = CLEAN();                         // the open task

// Set by install.js in the web version only.
const Installer = window.AiflyInstaller;
const lang = () => P.lang || 'pl';
const T = () => TEXT[lang()];
// Text with raised and lowered parts: [{a: text, u: up, d: down}]
const rich = (g) => (g || []).map((x) => esc(x.a) + (x.u ? `<sup>${esc(x.u)}</sup>` : '') + (x.d ? `<sub>${esc(x.d)}</sub>` : '')).join('');
const plain = (g) => (g || []).map((x) => x.a + x.u + x.d).join('');
function split(s) {
  const out = []; let p = 0;
  for (const m of s.matchAll(/([\^_])\{([^}]*)\}/g)) { out.push({ a: s.slice(p, m.index), u: m[1] === '^' ? m[2] : '', d: m[1] === '_' ? m[2] : '' }); p = m.index + m[0].length; }
  if (p < s.length || !out.length) out.push({ a: s.slice(p), u: '', d: '' });
  return out;
}

// ---------- modules ----------
const ownModule = (m) => ({
  id: m.id, own: true, help: 'hint', name: { pl: m.name.pl, en: m.name.en || m.name.pl }, soon: { pl: [], en: [] },
  topics: m.topics.map((t, i) => {
    const side = (L) => { const know = ((L === 'en' && t.know.en) || t.know.pl).split(/\n+/).filter(Boolean).map(split); return { title: (L === 'en' && t.title.en) || t.title.pl, p1: know[0] || [], ps: know.slice(1), use: [] }; };
    return { key: t.id, n: i + 1, pl: side('pl'), en: side('en'), fs: [], chart: null, board: null, tasks: t.tasks.map((z, j) => {
      const s = (L) => { const g = (o) => (L === 'en' && o.en) || o.pl, hint = split(g(z.hint) || TEXT[L].generic), good = split(g(z.good));
        return { tag: `${TEXT[L].task} ${j + 1}`, q: split(g(z.q)), good, check: g(z.hint) ? split(g(z.hint)) : null, unit: z.unit || '', opts: z.opts?.map((o) => split(g(o))), fb: z.opts?.map((o, k) => (k === z.ok ? good : hint)), wrongFb: [], other: hint }; };
      return { key: z.id, type: z.type, ok: z.ok, answer: z.answer, tol: Math.abs(z.answer || 0) * 1e-6, wrong: [], neg: z.answer < 0, pl: s('pl'), en: s('en') };
    }) };
  })
});
function build() {
  mods = BUILT_IN.map((b) => Object.assign({}, b, { topics: topicsOf[b.id].map((t) => Object.assign({ key: t.n }, t, { tasks: t.tasks.map((z, i) => Object.assign({ key: i + 1 }, z)) })) }));
  for (const m of Store.modules) { try { mods.push(ownModule(m)); } catch { /* skip a record this version cannot read */ } }
}
const mod = (id) => mods.find((m) => m.id === id);
const tKey = (m, t) => `${m.id}_${t.key}`;
const zKey = (m, t, z) => `${m.id}_${t.key}_${z.key}`;
const rec = (m, t) => P.topics[tKey(m, t)] || {};
const done = (m, t) => !!(rec(m, t).pass || rec(m, t).known);
const open = (m, i) => i === 0 || done(m, m.topics[i]) || m.topics.slice(0, i).every((t) => done(m, t));
const need = (t) => Math.ceil(t.tasks.length * 0.8);
function saveTopic(m, t, change) { const k = tKey(m, t); P.topics[k] = Object.assign({}, P.topics[k], change, { ts: Date.now() }); Store.touch('topics', k); }
function setLast(m, t) { P.last = { m: m.id, t: String(t.key), ts: Date.now() }; Store.touch('last'); }
const newRound = (t) => ({ q: t.tasks.map((_, i) => i), at: 0, first: t.tasks.map(() => null), end: false });

// What the open task is, in either mode.
function cur() {
  const m = mod(view.m); if (!m) return null;
  const ti = m.topics.findIndex((t) => String(t.key) === view.t); if (ti < 0) return null;
  const t = m.topics[ti];
  if (view.s === 'solo') { const i = t.tasks.findIndex((z) => String(z.key) === view.z); return i < 0 ? null : { m, t, ti, i, z: t.tasks[i], solo: true }; }
  let r = rec(m, t).round;
  if (!r || r.first.length !== t.tasks.length || (t.tasks.length && !t.tasks[r.q[r.at]])) r = newRound(t);
  const i = r.q[r.at];
  return { m, t, ti, r, i, z: t.tasks[i] };
}

// ---------- moving between screens ----------
const hashOf = (v) => v.s === 'home' ? '' : v.s === 'move' || v.s === 'install' ? v.s : v.s === 'mod' ? v.m : v.s === 'edit' ? (v.m ? `${v.m}-edit` : 'new-module') : v.s === 'solo' ? `${v.m}-${v.t}-${v.z}` : `${v.m}-${v.t}` + (v.s === 'know' ? '' : `-${v.s}`);
function fromHash() {
  const h = location.hash.slice(1);
  if (!h) return { s: 'home' };
  if (h === 'move' || (h === 'install' && Installer?.offer)) return { s: h };
  if (h === 'new-module') return Store.canAdd ? { s: 'edit', m: '' } : { s: 'home' };
  const [m, t, z] = h.split('-'), M = mod(m);
  if (!M) return { s: 'home' };
  if (t === 'edit') return M.own && Store.canAdd ? { s: 'edit', m } : { s: 'mod', m };
  const i = M.topics.findIndex((x) => String(x.key) === t);
  if (i < 0) return { s: 'mod', m };
  if (z && z !== 'work' && z !== 'end') return M.topics[i].tasks.some((x) => String(x.key) === z) ? { s: 'solo', m, t, z } : { s: 'mod', m };
  if (!open(M, i) || (z && !M.topics[i].tasks.length)) return { s: 'mod', m };
  if (z === 'end') return rec(M, M.topics[i]).round?.end ? { s: 'end', m, t } : { s: 'know', m, t };
  return { s: z || 'know', m, t };
}
function go(v, keepTask) {
  view = v; ask = ''; sure = false; warn = '';
  if (!keepTask) X = CLEAN();
  if (v.s === 'edit') draft = v.m ? JSON.parse(JSON.stringify(Store.modules.find((x) => x.id === v.m))) : draft && !draft.saved ? draft : freshModule();
  if (v.s === 'move') { move = { code: '', note: '', bad: false }; Store.exportCode().then((c) => { move.code = c; const a = $('#code'); if (a) a.value = c; }); }
  const h = hashOf(v);
  if (location.hash.slice(1) !== h) location.hash = h;
  draw(); scrollTo(0, 0);
}
addEventListener('hashchange', () => {
  if (!mods.length || location.hash.slice(1) === hashOf(view)) return;
  go(fromHash());
});

// ---------- pieces of screens ----------
const backBar = (right) => `<div class="bar"><button class="back" data-do="back">${icon.back}${T().back}</button><span class="soft small">${right}</span></div>`;
function figure(c) {
  if (!c) return '';
  const i = lang() === 'pl' ? 0 : 1;
  return `<svg class="fig" aria-hidden="true" viewBox="0 0 326 186">${c.l.map((k) => `<path d="${esc(k.d)}" fill="none" stroke="${esc(k.s)}" stroke-width="${esc(k.w)}" stroke-dasharray="${esc(k.a)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}${c.d.map((k) => `<circle cx="${k.x}" cy="${k.y}" r="${k.r}" fill="${k.f}"/>`).join('')}${c.t.map((k) => `<text x="${k.x}" y="${k.y}" text-anchor="${k.h}" font-family="Mynerve, cursive" fill="${k.f}" font-size="${k.z}">${esc(k.t[i])}</text>`).join('')}</svg>`;
}
function chessboard(b, live) {
  const cells = [], names = T().pieces;
  b.fen.split('/').forEach((row, y) => { let x = 0; for (const c of row) { if (c >= '1' && c <= '8') for (let j = 0; j < Number(c); j++) cells.push([y, x++, '']); else cells.push([y, x++, c]); } });
  return `<div class="board" ${live ? 'role="group"' : 'aria-hidden="true"'}>${cells.map(([y, x, c]) => {
    const n = 'abcdefgh'[x] + (8 - y), white = c && c === c.toUpperCase(), tag = live ? 'button' : 'div';
    const cls = [(x + y) % 2 ? 'd' : '', b.last.includes(n) ? 'hot' : '', live && X.sel === n ? 'sel' : ''].join(' ');
    return `<${tag} class="${cls}" ${live ? `id="sq-${n}" data-do="square" data-v="${n}" data-own="${white ? 1 : ''}" aria-label="${n}${c ? ' ' + names[c] : ''}"${X.sel === n ? ' aria-pressed="true"' : ''}` : ''}><svg aria-hidden="true" viewBox="0 0 44 44">${c ? `<path d="${ART.pc[c.toLowerCase()]}" fill="${white ? '#F6F2E2' : '#0A0F0C'}" stroke="${white ? '#0A0F0C' : '#DDE3D2'}"/>` : ''}${x ? '' : `<text x="2.5" y="10">${8 - y}</text>`}${y < 7 ? '' : `<text x="41.5" y="42" text-anchor="end">${'abcdefgh'[x]}</text>`}</svg></${tag}>`;
  }).join('')}</div>`;
}

// ---------- screens ----------
function home() {
  const t = T(), L = lang();
  const info = (m) => { const n = m.topics.filter((x) => done(m, x)).length; return n ? t.doneN(n, m.topics.length) : t.topicsN(m.topics.length); };
  const [fn, ch, mi, ...own] = mods;
  const last = P.last && mod(P.last.m), lt = last && last.topics.find((x) => String(x.key) === P.last.t);
  const started = !!lt, cm = started ? last : fn, ct = lt || fn.topics[0];
  const words = (m) => `<span><span class="serif">${esc(m.name[L])}</span><span class="info">${info(m)}</span></span>`;
  return `<main class="home">
<div class="pane hello"><h1>${t.today}</h1></div>
<button class="tile main" data-do="mod" data-v="fn"><span class="serif hey">${t.today}</span><span class="art">${quintic}</span>${words(fn)}</button>
<button class="tile pic" data-do="mod" data-v="ch">${pieceArt('n', 84)}${words(ch)}</button>
<button class="tile pic" data-do="mod" data-v="mi"><span class="chalk" style="font-size:30px;white-space:nowrap">ζ(s) = 0</span>${words(mi)}</button>
${own.map((m) => `<button class="tile plain" data-do="mod" data-v="${esc(m.id)}">${words(m)}</button>`).join('')}
<div class="tile plain soon${own.length % 2 ? '' : ' wide half'}"><span><span class="serif">${SOON_MODULE[L]}</span><span class="info">${t.soon}</span></span></div>
${Store.canAdd ? `<button class="tile add wide half" data-do="new">${icon.plus}${t.add}</button>` : ''}
<div class="wide foot"><button class="btn cont" data-do="continue"><span>${started ? t.cont : t.begin}<span>${esc(ct[L].title)}</span></span>${icon.go}</button></div>
</main><div class="save"><span id="save">${saveText()}</span><div><button class="btn2" data-do="move">${t.move}</button>${Installer?.offer ? `<button class="btn2" data-do="install">${t.install}</button>` : ''}<claude-people></claude-people><claude-comment></claude-comment><claude-share></claude-share></div></div>`;
}
const saveText = () => ({ synced: T().savedAll, saving: T().saving, local: T().savedHere })[Store.state];

function modulePage() {
  const m = mod(view.m), t = T(), L = lang(), md = mode[m.id] || 'learn';
  const firstOpen = m.topics.findIndex((x, i) => !done(m, x) && open(m, i));
  const rows = m.topics.map((x, i) => {
    const r = rec(m, x), d = done(m, x), o = open(m, i), k = d ? 'done' : i === firstOpen ? 'now' : o ? '' : 'lock';
    const st = r.pass ? t.passedT : r.known ? t.knownT : i === firstOpen ? t.nowT : o ? '' : t.lockedT;
    return `<button class="topic ${k}" data-do="topic" data-v="${esc(x.key)}"><span class="dot">${d ? icon.done : o ? i + 1 : icon.lock}</span><span><span class="name">${esc(x[L].title)}</span><span class="st">${st}</span></span></button>`
      + (ask === String(x.key) ? `<div class="note"><p>${t.lockedAsk}</p><button class="btn2" data-do="skip" data-v="${esc(x.key)}">${t.skipTo}</button></div>` : '');
  }).join('') + m.soon[L].map((x) => `<div class="topic soon"><span class="dot">·</span><span><span class="name">${x}</span><span class="st">${t.soon}</span></span></div>`).join('');
  const f = filter[m.id] || '', list = listOf(m, f);
  const chip = (v, s) => `<button data-do="filter" data-v="${esc(v)}" aria-pressed="${f === v}">${esc(s)}</button>`;
  const tasks = list.map(({ t: x, z }) => { const r = P.tasks[zKey(m, x, z)];
    return `<button class="task" data-do="solo" data-t="${esc(x.key)}" data-v="${esc(z.key)}"><span><span class="serif">${esc(m.own ? plain(z[L].q).slice(0, 90) : z[L].tag)}</span><span class="st">${esc(x[L].title)}${r ? ' · ' + (r.ok ? t.solvedFirst : t.solved) : ''}</span></span>${r ? `<span style="color:var(--yellow)">${icon.done}</span>` : ''}</button>`; }).join('');
  return `<div class="pane"><button class="back" data-do="home">${icon.back}${t.back}</button><div class="head"><h1>${esc(m.name[L])}</h1>${m.own && Store.canAdd ? `<button class="btn2" data-do="edit">${t.editMod}</button>` : ''}</div></div>
<div class="seg"><button data-do="mode" data-v="learn" aria-pressed="${md === 'learn'}">${t.learn}</button><button data-do="mode" data-v="tasks" aria-pressed="${md === 'tasks'}">${t.tasks}</button></div>
<main class="modes ${md}"><section class="stack l"><div class="pane"><h2 class="wide-only">${t.learn}</h2><p class="soft">${m.topics.length ? (m.own ? t.topicsN(m.topics.length) : t.rule) : t.emptyTopics}</p></div>${rows}</section>
<section class="stack t"><div class="pane wide-only"><h2>${t.tasks}</h2></div>${m.topics.some((x) => x.tasks.length) ? `<div class="chips">${chip('', t.all)}${m.topics.filter((x) => x.tasks.length).map((x) => chip(String(x.key), x[L].title)).join('')}</div>${tasks}` : `<p class="pane soft">${t.emptyTasks}</p>`}</section></main>`;
}
const listOf = (m, f) => m.topics.filter((t) => !f || String(t.key) === f).flatMap((t) => t.tasks.map((z) => ({ t, z })));

function knowPart(c) {
  const t = T(), K = c.t[lang()], r = rec(c.m, c.t), moved = c.r.at > 0 || c.r.first.some((x) => x !== null);
  const n = c.t.tasks.length;
  return `<section class="k"><div class="pane hi text"><h1>${esc(K.title)}</h1>${figure(c.t.chart)}${c.t.board ? chessboard(c.t.board) : ''}</div>
<div class="pane text" style="flex:1 0 auto"><p>${rich(K.p1)}</p>${c.t.fs.length ? `<div>${c.t.fs.map((f) => `<div class="formula">${rich(f[lang()])}</div>`).join('')}</div>` : ''}${K.ps.map((p) => `<p>${rich(p)}</p>`).join('')}
${n ? '' : `<p class="soft">${t.noTasks}</p>`}<div>${r.known && !r.pass ? `<button class="btn2" data-do="unknown">${t.unKnow}</button>` : r.pass || !n ? '' : `<button class="btn2" data-do="known">${t.iKnow}</button>`}</div></div>
${n ? `<div class="foot only-narrow"><button class="btn" data-do="work">${moved && !c.r.end ? t.resume : t.go}</button></div>` : done(c.m, c.t) ? '' : `<div class="foot"><button class="btn" data-do="markpass">${t.markDone}</button></div>`}</section>`;
}
function readNumber(v) {
  // Accepts "11 910", "11910,16", "11,910" in English, "x = 6" and a trailing unit.
  let x = v.replace(/[\s\u00a0]/g, '').replace(/−/g, '-').replace(/^[a-z]+=/i, '').replace(/[^\d]+$/, '');
  if (lang() === 'en') x = x.replace(/,(?=\d{3}(\D|$))/g, '');
  x = x.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : null;
}
function verdict(z) {
  if (z.type === 'choice') return X.pick === z.ok;
  const n = readNumber(X.val);
  return n !== null && Math.abs(n - z.answer) <= z.tol + 1e-9;
}
function taskPart(c) {
  const t = T(), L = lang(), z = c.z, s = z[L], isB = z.type === 'board';
  const right = X.checked && (isB || verdict(z)), wrong = X.checked && !right;
  let body = '', fb = '';
  if (z.type === 'choice') {
    body = `<div class="opts">${s.opts.map((o, i) => `<button class="opt ${X.pick === i ? (right ? 'hit' : wrong ? 'on miss' : 'on') : ''}" id="opt-${i}" data-do="pick" data-v="${i}" aria-pressed="${X.pick === i}"><span class="chalk">${'ABCD'[i]}</span><span>${rich(o)}</span></button>`).join('')}</div>`;
    if (X.checked) fb = rich(s.fb[X.pick]);
  } else if (z.type === 'number') {
    body = `<div><label class="num">${t.your}<span><input type="text" id="answer" autocomplete="off" inputmode="${z.neg ? 'text' : 'decimal'}" value="${esc(X.val)}" class="${right ? 'ok' : wrong || X.bad ? 'no' : ''}"${right ? ' readonly' : ''}>${esc(s.unit || '')}</span></label>${X.bad ? `<p class="warn" style="padding:0 16px">${t.num}</p>` : ''}</div>`;
    if (right) fb = rich(s.good);
    else if (wrong) { const n = readNumber(X.val), w = z.wrong.find((x) => Math.abs(n - x[0]) <= x[1] + 1e-9); fb = rich(w ? s.wrongFb[w[2]] : s.other); }
  } else {
    const f = z.frames[X.step], g = X.msg;
    let h = '', cls = '', msg = esc(t.tapMsg);
    if (g?.k === 'illegal') { h = t.notYet; msg = esc(t.illegal); }
    if (g?.k === 'mid') { h = t.good; cls = 'ok'; msg = rich(s.mid[g.i]); }
    if (g?.k === 'bad') { h = t.notYet; msg = esc(f.bad?.[g.mv]?.[L === 'pl' ? 0 : 1] || t.wrongMove); }
    body = `<div class="boardbox">${chessboard(f, true)}</div>${right ? '' : `<div class="pane fb" id="fb">${h ? `<strong class="${cls}">${h}</strong>` : ''}<span>${msg}</span></div>`}`;
    if (right) fb = rich(s.good);
  }
  const chart = z.chart && !z.show, pic = c.m.picture;
  const help = [
    chart ? `<button class="btn2" id="h-chart" data-do="chart" aria-expanded="${X.chart}">${X.chart ? (pic ? t.picOff : t.chartOff) : pic ? t.pic : t.chart}</button>` : '',
    s.check ? `<button class="btn2" id="h-sub" data-do="sub" aria-expanded="${X.sub}">${t[c.m.help]}</button>` : '',
    isB && X.step > 0 && !right ? `<button class="btn2" id="h-re" data-do="restart">${t.restart}</button>` : ''].join('');
  const empty = z.type === 'choice' ? X.pick === null : !X.val.trim();
  const lastOne = c.solo ? !nextSolo(c) : c.r.at === c.r.q.length - 1;
  const main = right ? `<button class="btn" id="main" data-do="next">${lastOne ? (c.solo ? t.toList : t.result) : t.next}</button>` : wrong ? `<button class="btn" id="main" data-do="retry">${t.retry}</button>` : isB ? '' : `<button class="btn" id="main" data-do="check"${empty ? ' disabled' : ''}>${t.check}</button>`;
  return `<section class="w"><div class="pane hi stack"><span class="soft small">${esc(s.tag)}</span><p class="q">${rich(s.q)}</p>${z.f ? `<div class="formula">${rich(z.f[L])}</div>` : ''}</div>
${z.chart && z.show ? `<div class="pane">${figure(z.chart)}</div>` : ''}${body}
${help ? `<div class="help">${help}</div>` : ''}
${X.checked ? `<div class="pane fb" id="fb"><strong class="${right ? 'ok' : ''}">${right ? t.good : t.notYet}</strong><span>${fb}</span></div>` : ''}
${X.sub && s.check ? `<div class="pane">${rich(s.check)}</div>` : ''}${chart && X.chart ? `<div class="pane">${figure(z.chart)}</div>` : ''}
${main ? `<div class="foot">${main}</div>` : ''}</section>`;
}
function study() {
  const c = cur(), t = T();
  if (c.solo) return backBar(esc(c.t[lang()].title)) + `<main class="study work solo">${taskPart(c)}</main>`;
  const n = c.t.tasks.length;
  const count = `${t.task} ${c.r.at + 1} ${t.of} ${c.r.q.length}`;
  const where = view.s === 'know' ? `${t.topic} ${c.ti + 1}` : count;
  return backBar(view.s === 'work' ? `<span class="wide-only">${where}</span><button class="btn2 narrowbtn" style="min-height:44px" data-do="toknow">${t.know}</button>` : `${where}`)
    + `<main class="study ${view.s} ${n ? 'both' : 'solo'}">${knowPart(c)}${n && c.z ? taskPart(c).replace('<span class="soft small">', `<span class="soft small">${count} · `) : ''}</main>`;
}
function endPage() {
  const c = cur(), t = T(), L = lang(), first = c.r.first, n = first.length, good = first.filter((x) => x === true).length, pass = good >= need(c.t);
  const nextT = c.m.topics[c.ti + 1];
  const bad = first.includes(false), btn = (cls, d, s) => `<button class="${cls}" data-do="${d}">${s}</button>`;
  const acts = pass
    ? (nextT ? btn('btn', 'nexttopic', t.nextT) : btn('btn', 'tomod', t.toModule)) + (bad ? btn('btn2', 'redo', t.redo) : '') + btn('btn2', 'again', t.again) + (nextT ? btn('btn2', 'tomod', t.toModule) : '')
    : btn('btn', 'redo', t.redo) + btn('btn2', 'toknow', t.review) + btn('btn2', 'tomod', t.toModule);
  return `<main class="narrow"><div class="end">${mark(104)}<h1>${pass ? t.passed : t.notPassed}</h1><p>${esc(c.t[L].title)}</p><p class="soft">${t.score(good, n)}</p></div>
<div class="pane">${c.t.tasks.map((z, i) => `<div class="res"><span>${esc(z[L].tag)}</span><b class="${first[i] ? 'ok' : ''}">${first[i] ? t.first : t.later}</b></div>`).join('')}</div>
${pass && c.t[L].use.length ? `<div class="pane stack"><h2>${t.useH}</h2><p>${rich(c.t[L].use)}</p></div>` : ''}
${pass ? `<div class="pane stack">${nextT ? `<span style="color:var(--yellow);font-weight:600">${t.unlocked}</span><h2>${esc(nextT[L].title)}</h2>` : `<p>${t.allDone}</p>`}</div>` : ''}
<div class="stack" style="padding:8px 8px 16px;margin-top:auto">${acts}</div></main>`;
}

// ---------- module editor ----------
const uid = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');
const two = () => ({ pl: '', en: '' });
const freshModule = () => ({ id: 'u' + uid(), made: Date.now(), name: two(), topics: [] });
function editor() {
  const t = T();
  const get = (p) => p.split('.').reduce((o, k) => o?.[k], draft) ?? '';
  const line = (p, s) => `<label class="f">${s}<input type="text" id="${p}" data-path="${p}" value="${esc(get(p))}" autocomplete="off"></label>`;
  const area = (p, s) => `<label class="f">${s}<textarea id="${p}" data-path="${p}">${esc(get(p))}</textarea></label>`;
  const task = (z, p, j) => `<div class="sub"><div class="head"><h3>${t.task} ${j + 1}</h3><button class="del" data-do="deltask" data-v="${p}">${t.remove}</button></div>
<div class="pair">${area(p + '.q.pl', t.qPl)}${area(p + '.q.en', t.qEn)}</div>
${z.type === 'choice' ? `<div class="stack" role="radiogroup" aria-label="${t.optsH}"><p style="font-weight:600;font-size:16px">${t.optsH}</p>${z.opts.map((_, k) => `<div class="optrow"><input type="radio" name="${p}.ok" id="${p}.ok.${k}" data-ok="${p}" value="${k}" aria-label="${t.opt} ${'ABCD'[k]}"${z.ok === k ? ' checked' : ''}><div class="pair"><input type="text" id="${p}.opts.${k}.pl" data-path="${p}.opts.${k}.pl" value="${esc(z.opts[k].pl)}" placeholder="${t.opt} ${'ABCD'[k]}" aria-label="${t.opt} ${'ABCD'[k]}"><input type="text" id="${p}.opts.${k}.en" data-path="${p}.opts.${k}.en" value="${esc(z.opts[k].en)}" placeholder="${'ABCD'[k]} ${t.en}" aria-label="${t.opt} ${'ABCD'[k]} ${t.en}"></div></div>`).join('')}</div>`
    : `<div class="pair">${line(p + '.raw', t.answer)}${line(p + '.unit', t.unit)}</div>`}
<div class="pair">${area(p + '.hint.pl', t.hintPl)}${area(p + '.hint.en', t.hintEn)}</div><div class="pair">${area(p + '.good.pl', t.goodPl)}${area(p + '.good.en', t.goodEn)}</div></div>`;
  return `<main class="narrow"><div class="pane"><button class="back" data-do="back">${icon.back}${t.back}</button><h1>${view.m ? t.editMod : t.newMod}</h1></div>
<div class="pane text"><div class="pair">${line('name.pl', t.namePl)}${line('name.en', t.nameEn)}</div><p class="soft small">${t.enNote}</p></div>
<div class="pane text"><h2>${t.topicsH}</h2>${draft.topics.map((x, i) => { const p = `topics.${i}`; return `<div class="sub"><div class="head"><h3>${t.topic} ${i + 1}</h3><button class="del" data-do="deltopic" data-v="${i}">${t.remove}</button></div>
<div class="pair">${line(p + '.title.pl', t.titlePl)}${line(p + '.title.en', t.titleEn)}</div><div class="pair">${area(p + '.know.pl', t.knowPl)}${area(p + '.know.en', t.knowEn)}</div>
${x.tasks.map((z, j) => task(z, `${p}.tasks.${j}`, j)).join('')}<div class="row"><button class="btn2" data-do="addtask" data-v="${i}" data-type="choice">${t.addChoice}</button><button class="btn2" data-do="addtask" data-v="${i}" data-type="number">${t.addNumber}</button></div></div>`; }).join('')}
<button class="btn2" data-do="addtopic">${t.addTopic}</button></div>
${view.m ? `<div class="pane text">${sure ? `<p>${t.delSure}</p><div class="row"><button class="btn2" data-do="delyes">${t.delYes}</button><button class="btn2" data-do="delno">${t.cancel}</button></div>` : `<div><button class="del" style="padding:0" data-do="delmod">${t.delMod}</button></div>`}</div>` : ''}
<div class="foot">${warn ? `<p class="warn" id="fb" style="padding:4px 16px 10px">${esc(warn)}</p>` : ''}<button class="btn" id="main" data-do="savemod">${t.save}</button></div></main>`;
}
function problem() {
  const t = T();
  if (!draft.name.pl.trim()) return t.needName;
  for (const [i, x] of draft.topics.entries()) {
    if (!x.title.pl.trim()) return `${t.needTitle} ${i + 1}.`;
    for (const [j, z] of x.tasks.entries()) {
      const at = ` ${j + 1} ${t.inTopic} ${i + 1}.`;
      if (!z.q.pl.trim()) return t.needQ + at;
      if (z.type === 'choice' && (z.ok === null || z.opts.some((o) => !o.pl.trim()))) return t.needOpt + at;
      if (z.type === 'number') { z.answer = readNumber(z.raw || ''); if (z.answer === null) return t.needNum + at; }
    }
  }
  return '';
}

// ---------- moving progress, installing ----------
const topPane = (h, p) => `<div class="pane"><button class="back" data-do="home">${icon.back}${T().back}</button><h1>${h}</h1><p class="soft" style="margin-top:10px">${p}</p></div>`;
function movePage() {
  const t = T();
  return `<main class="narrow">${topPane(t.move, t.moveLead)}
${move.note ? `<p class="pane ${move.bad ? 'warn' : ''}" id="fb">${move.note}</p>` : ''}
<div class="pane text"><h2>${t.moveOut}</h2><button class="btn" data-do="copy">${t.copy}</button><label class="f">${t.code}<textarea id="code" readonly spellcheck="false">${esc(move.code)}</textarea></label></div>
<div class="pane text"><h2>${t.moveIn}</h2><label class="f">${t.paste}<textarea id="paste" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></label><button class="btn2" data-do="load">${t.load}</button></div></main>`;
}
function installPage() {
  const t = T(), ios = Installer.ios;
  return `<main class="narrow">${topPane(t.install, t.installLead)}
${Installer.prompt ? `<div class="pane"><button class="btn" style="width:100%" data-do="installnow">${t.installNow}</button></div>` : `<ol class="pane steps">${t.installSteps[ios ? 'ios' : 'other'].map((x) => `<li>${x}</li>`).join('')}</ol>`}
${ios ? `<p class="pane">${t.installWarn}</p>` : ''}</main>`;
}

// ---------- drawing ----------
function draw() {
  const t = T(), L = lang(), keep = document.activeElement?.id;
  if (['know', 'work', 'end', 'solo'].includes(view.s) && !cur()) view = { s: 'home' };
  if (view.s === 'mod' && !mod(view.m)) view = { s: 'home' };
  document.documentElement.lang = L;
  const chips = $('.chips')?.scrollLeft;
  const body = { home, mod: modulePage, know: study, work: study, solo: study, end: endPage, edit: editor, move: movePage, install: installPage }[view.s]();
  $('#app').innerHTML = `<header class="top"><button class="logo" data-do="home" aria-label="AI-fly Effect">${mark(40)}<span>AI-fly <b>Effect</b></span></button><div class="lang"><button data-do="lang" data-v="pl" id="l-pl" aria-label="Polski" aria-pressed="${L === 'pl'}">PL</button><button data-do="lang" data-v="en" id="l-en" aria-label="English" aria-pressed="${L === 'en'}">EN</button></div></header>${body}`;
  if (chips && $('.chips')) $('.chips').scrollLeft = chips;
  if (keep) document.getElementById(keep)?.focus({ preventScroll: true });
}
function showFeedback() {
  const f = $('#fb');
  if (!f) return;
  $('#live').textContent = f.textContent;
  const r = f.getBoundingClientRect(), room = innerHeight - ($('.foot:not(.only-narrow)')?.offsetHeight || 0) - 8;
  if (r.bottom > room) scrollBy({ top: Math.min(r.bottom - room, r.top - 60), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}

// ---------- answers ----------
function mark1(c, ok) {
  // Only the first answer to a task counts for passing a topic.
  if (c.solo) { if (X.first === null) X.first = ok; return; }
  if (c.r.first[c.i] !== null) return;
  const first = c.r.first.slice(); first[c.i] = ok;
  saveTopic(c.m, c.t, { round: Object.assign({}, c.r, { first }) });
}
function solved(c) {
  const k = zKey(c.m, c.t, c.z), was = P.tasks[k], ok = c.solo ? X.first === true : cur().r.first[c.i] === true;
  P.tasks[k] = { ok: ok || !!was?.ok, ts: Date.now() };
  Store.touch('tasks', k);
}
function check() {
  const c = cur(), z = c.z;
  if (X.checked || (z.type === 'choice' ? X.pick === null : !X.val.trim())) return;
  if (z.type === 'number' && readNumber(X.val) === null) { X.bad = true; draw(); $('#live').textContent = T().num; return; }
  const ok = verdict(z);
  mark1(c, ok); X.checked = true; X.bad = false;
  if (ok) solved(c);
  draw(); $('#main')?.focus({ preventScroll: true }); showFeedback();
}
function square(sq, own) {
  const c = cur(), f = c.z.frames[X.step];
  if (!f.legal) return;
  if (own) { X.sel = X.sel === sq ? '' : sq; draw(); return; }
  if (!X.sel) return;
  const mv = X.sel + sq, legal = (f.legal[X.sel] || []).includes(sq);
  X.sel = '';
  if (!legal) X.msg = { k: 'illegal' };
  else if (mv === f.good) {
    X.step += 1;
    if (c.z.frames[X.step].legal) X.msg = { k: 'mid', i: X.step - 1 };
    else { X.msg = null; X.checked = true; mark1(c, true); solved(c); }
  } else { if (!f.soft.includes(mv)) mark1(c, false); X.msg = { k: 'bad', mv }; }
  draw(); showFeedback();
}
const nextSolo = (c) => { const l = listOf(c.m, filter[c.m.id] || ''), i = l.findIndex((x) => x.t === c.t && x.z === c.z); return i < 0 ? null : l[i + 1]; };
function next() {
  const c = cur();
  if (c.solo) { const n = nextSolo(c); if (n) go({ s: 'solo', m: c.m.id, t: String(n.t.key), z: String(n.z.key) }); else { mode[c.m.id] = 'tasks'; go({ s: 'mod', m: c.m.id }); } return; }
  if (c.r.at < c.r.q.length - 1) { saveTopic(c.m, c.t, { round: Object.assign({}, c.r, { at: c.r.at + 1 }) }); go({ s: 'work', m: c.m.id, t: view.t }); return; }
  const pass = c.r.first.filter((x) => x === true).length >= need(c.t);
  saveTopic(c.m, c.t, Object.assign({ round: Object.assign({}, c.r, { end: true }) }, pass ? { pass: rec(c.m, c.t).pass || Date.now() } : {}));
  const n = c.m.topics[c.ti + 1];
  if (pass && n && !done(c.m, n)) setLast(c.m, n);
  go({ s: 'end', m: c.m.id, t: view.t });
}
function openTopic(m, t) {
  if (!done(m, t) || !P.last) setLast(m, t);
  const r = rec(m, t).round;
  if (!r || r.end || r.first.length !== t.tasks.length) saveTopic(m, t, { round: newRound(t) });
  go({ s: 'know', m: m.id, t: String(t.key) });
}

// ---------- taps ----------
const actions = {
  home: () => go({ s: 'home' }),
  mod: (v) => go({ s: 'mod', m: v }),
  tomod: () => go({ s: 'mod', m: view.m }),
  back: () => {
    if (view.s === 'edit') { if (view.m) draft = null; go(view.m ? { s: 'mod', m: view.m } : { s: 'home' }); }
    else if (view.s === 'solo') { mode[view.m] = 'tasks'; go({ s: 'mod', m: view.m }); }
    else go({ s: 'mod', m: view.m });
  },
  lang: (v) => { P.lang = v; Store.touch('lang'); draw(); },
  mode: (v) => { mode[view.m] = v; draw(); },
  filter: (v) => { filter[view.m] = v; draw(); },
  solo: (v, d) => go({ s: 'solo', m: view.m, t: d.t, z: v }),
  topic: (v) => { const m = mod(view.m), i = m.topics.findIndex((t) => String(t.key) === v); if (open(m, i)) openTopic(m, m.topics[i]); else { ask = ask === v ? '' : v; draw(); $('.note')?.scrollIntoView({ block: 'nearest' }); } },
  skip: (v) => { const m = mod(view.m), i = m.topics.findIndex((t) => String(t.key) === v); m.topics.slice(0, i).forEach((t) => { if (!done(m, t)) saveTopic(m, t, { known: true }); }); openTopic(m, m.topics[i]); },
  continue: () => { const m = (P.last && mod(P.last.m)) || mods[0], t = m.topics.find((x) => String(x.key) === P.last?.t) || mods[0].topics[0], M = m.topics.includes(t) ? m : mods[0], r = rec(M, t).round;
    if (r && !r.end && (r.at > 0 || r.first.some((x) => x !== null))) go({ s: 'work', m: M.id, t: String(t.key) }); else openTopic(M, t); },
  known: () => { const c = cur(), n = c.m.topics[c.ti + 1]; saveTopic(c.m, c.t, { known: true }); if (n && !done(c.m, n)) setLast(c.m, n); go({ s: 'mod', m: view.m }); },
  unknown: () => { const c = cur(); saveTopic(c.m, c.t, { known: false }); draw(); },
  markpass: () => { const c = cur(); saveTopic(c.m, c.t, { pass: Date.now() }); go({ s: 'mod', m: view.m }); },
  work: () => go({ s: 'work', m: view.m, t: view.t }, true),
  toknow: () => { const c = cur(); if (c.r.end) openTopicRedo(c); go({ s: 'know', m: view.m, t: view.t }, true); },
  pick: (v) => { if (X.checked && verdict(cur().z)) return; X.pick = Number(v); X.checked = false; draw(); },
  square: (v, d) => square(v, !!d.own),
  check, next,
  retry: () => { X.pick = null; X.val = ''; X.checked = false; draw(); ($('#answer') || $('#opt-0'))?.focus({ preventScroll: true }); },
  chart: () => { X.chart = !X.chart; draw(); },
  sub: () => { X.sub = !X.sub; draw(); },
  restart: () => { X.step = 0; X.sel = ''; X.msg = null; draw(); },
  redo: () => { const c = cur(); openTopicRedo(c); go({ s: 'work', m: view.m, t: view.t }); },
  again: () => { const c = cur(); saveTopic(c.m, c.t, { round: newRound(c.t) }); go({ s: 'know', m: view.m, t: view.t }); },
  nexttopic: () => { const c = cur(); openTopic(c.m, c.m.topics[c.ti + 1]); },
  move: () => go({ s: 'move' }),
  copy: async () => { try { await navigator.clipboard.writeText(move.code); move.note = T().copied; } catch { move.note = T().copyBy; } move.bad = false; draw(); showFeedback(); },
  load: async () => {
    const text = $('#paste').value;
    try { await Store.importCode(text); build(); move = { code: await Store.exportCode(), note: T().loaded, bad: false }; }
    catch { move.note = T().badCode; move.bad = true; }
    if (view.s !== 'move') return;
    draw(); if (move.bad) $('#paste').value = text;
    showFeedback();
  },
  install: () => go({ s: 'install' }),
  installnow: async () => { await Installer.ask(); go({ s: 'home' }); },
  new: () => go({ s: 'edit', m: '' }),
  edit: () => go({ s: 'edit', m: view.m }),
  addtopic: () => { draft.topics.push({ id: uid(), title: two(), know: two(), tasks: [] }); draw(); document.getElementById(`topics.${draft.topics.length - 1}.title.pl`)?.focus(); },
  deltopic: (v) => { draft.topics.splice(Number(v), 1); draw(); },
  addtask: (v, d) => { const l = draft.topics[Number(v)].tasks; l.push(Object.assign({ id: uid(), type: d.type, q: two(), hint: two(), good: two() }, d.type === 'choice' ? { opts: [two(), two(), two(), two()], ok: null } : { raw: '', unit: '', answer: null })); draw(); document.getElementById(`topics.${v}.tasks.${l.length - 1}.q.pl`)?.focus(); },
  deltask: (v) => { const p = v.split('.'); draft.topics[p[1]].tasks.splice(Number(p[3]), 1); draw(); },
  delmod: () => { sure = true; draw(); },
  delno: () => { sure = false; draw(); },
  delyes: async () => { try { await Store.deleteModule(view.m); draft = null; build(); go({ s: 'home' }); } catch { warn = T().saveErr; draw(); } },
  savemod: async () => {
    warn = problem();
    if (warn) { draw(); showFeedback(); return; }
    const b = $('#main'); b.disabled = true;
    try { await Store.saveModule(JSON.parse(JSON.stringify(draft))); const id = draft.id; draft = null; build(); go({ s: 'mod', m: id }); }
    catch { warn = T().saveErr; draw(); showFeedback(); }
  }
};
// A round with only the tasks missed last time; the others keep their result.
function openTopicRedo(c) {
  const q = c.r.first.flatMap((x, i) => (x === false ? [i] : []));
  saveTopic(c.m, c.t, { round: q.length ? { q, at: 0, first: c.r.first.map((x) => (x === false ? null : x)), end: false } : newRound(c.t) });
}
$('#app').addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) actions[b.dataset.do](b.dataset.v, b.dataset); });
$('#app').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'answer') { e.preventDefault(); check(); } });
$('#app').addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'answer') { X.val = el.value; if (X.checked || X.bad) { X.checked = false; X.bad = false; draw(); const a = $('#answer'); a.setSelectionRange(a.value.length, a.value.length); } else $('#main').disabled = !X.val.trim(); }
  if (el.dataset.path) { const p = el.dataset.path.split('.'), k = p.pop(); p.reduce((o, x) => o[x], draft)[k] = el.value; }
  if (el.dataset.ok) { const p = el.dataset.ok.split('.'); draft.topics[p[1]].tasks[p[3]].ok = Number(el.value); }
});

// ---------- start ----------
Installer?.listen(() => { if (mods.length && (view.s === 'home' || view.s === 'install')) { if (!Installer.offer) view = { s: 'home' }; draw(); } });
Store.listen((what) => {
  if (!mods.length) return;
  if (what === 'status') { const s = $('#save'); if (s) s.textContent = saveText(); return; }
  if (what === 'modules') { build(); if (view.s === 'mod' && !mod(view.m)) view = { s: 'home' }; }
  // Never redraw under someone who is answering or writing.
  if (view.s === 'home' || view.s === 'mod') draw();
});
async function start(kept) {
  $('#app').innerHTML = `<p class="pane">${T().loading}</p>`;
  try {
    const all = await Promise.all(BUILT_IN.map((b) => fetch(b.file).then((r) => { if (!r.ok) throw new Error(b.file); return r.json(); })));
    BUILT_IN.forEach((b, i) => { topicsOf[b.id] = all[i]; });
  } catch { $('#app').innerHTML = `<p class="pane">${T().loadErr}</p>`; return; }
  build();
  if (kept?.draft) draft = kept.draft;
  mode = kept?.mode || {}; filter = kept?.filter || {};
  const d = draft;
  go(kept?.view || fromHash());
  if (view.s === 'edit' && d) draft = d;
  if (kept?.X) X = kept.X;
  if (kept) draw();
  Store.connect();
}
// A new version of the page reloads it: carry over the open task and an unsaved module.
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ view, X, mode, filter, draft }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
