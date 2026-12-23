// Progress and added modules.
// Everything is kept in this browser at once; when the page is opened in Claude,
// the same data also goes to the artifact's database, so other devices see it.
//
// progress = {
//   lang, last: {m, t, ts},
//   topics: { fn_3: {pass, known, round: {q, at, first, end}, ts} },
//   tasks:  { fn_3_2: {ok, ts} }        ok: solved on the first try
// }
const Store = (() => {
  const KEY = 'aifly.progress', MODS = 'aifly.modules';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is off: the database still saves */ } };
  const empty = () => ({ lang: '', last: null, topics: {}, tasks: {} });
  const progress = Object.assign(empty(), read(KEY, {}));
  let modules = read(MODS, []);
  let mine = null, shared = null, canAdd = true, exists = false, ready = false, state = 'local', busy = false, timer = 0, retries = 0;
  let dirty = {};
  let onChange = () => {};
  const setState = (s) => { if (s !== state) { state = s; onChange('status'); } };

  function touch(part, key) {
    keep(KEY, progress);
    if (key) (dirty[part] ||= {})[key] = progress[part][key];
    else dirty[part] = progress[part];
    if (mine) { setState('saving'); schedule(500); }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, ms); }
  async function flush() {
    if (!mine || !ready || busy || !Object.keys(dirty).length) return;
    busy = true;
    const sent = dirty; dirty = {};
    try {
      // The saved copy outlives this call, so send a plain copy of it.
      const body = JSON.parse(JSON.stringify(exists ? sent : progress));
      await (exists ? mine.update(body) : mine.set(body));
      exists = true; retries = 0;
    } catch {
      for (const p of Object.keys(sent)) dirty[p] = p === 'topics' || p === 'tasks' ? Object.assign({}, sent[p], dirty[p]) : dirty[p] ?? sent[p];
      retries += 1;
    }
    busy = false;
    if (!Object.keys(dirty).length) setState('synced');
    else if (retries > 5) setState('local');
    else schedule(retries ? 2000 * retries : 300);
  }
  // Two devices can both be ahead, so the newer record of each topic and task wins.
  function merge(remote) {
    let changed = false;
    for (const part of ['topics', 'tasks']) {
      const there = remote[part] || {}, here = progress[part];
      for (const k of new Set([...Object.keys(there), ...Object.keys(here)])) {
        const a = here[k], b = there[k];
        if (!b || (a && a.ts > b.ts)) { (dirty[part] ||= {})[k] = a; if (b && b.pass && !a.pass) a.pass = b.pass; if (b && part === 'tasks' && b.ok) a.ok = true; }
        else if (!a || b.ts > a.ts) { const n = JSON.parse(JSON.stringify(b)); if (a && a.pass && !n.pass) n.pass = a.pass; if (a && part === 'tasks' && a.ok) n.ok = true; here[k] = n; changed = true; }
      }
    }
    const l = remote.last;
    if (l && (!progress.last || l.ts > progress.last.ts)) { progress.last = { m: l.m, t: l.t, ts: l.ts }; changed = true; }
    else if (progress.last && (!l || progress.last.ts > l.ts)) dirty.last = progress.last;
    if (!progress.lang && remote.lang) { progress.lang = remote.lang; changed = true; }
    keep(KEY, progress);
    return changed;
  }
  async function connect() {
    const use = async (n) => { try { return await window.claude?.use(n); } catch { return null; } };
    const [db, user] = await Promise.all([use('db'), use('user')]);
    if (!db) return;
    shared = db.collection('modules');
    if (user) canAdd = await user.canEdit();
    onChange('modules');
    shared.onSnapshot((s) => {
      if (s.metadata.fromCache && s.empty) return;
      modules = s.docs.map((d) => Object.assign(JSON.parse(JSON.stringify(d.data())), { id: d.id })).sort((a, b) => a.made - b.made);
      keep(MODS, modules); onChange('modules');
    }, () => {});
    const id = user && await user.id();
    if (!id) return;
    mine = db.doc(`data/users/${id}/progress`);
    mine.onSnapshot((s) => {
      if (s.metadata.fromCache || s.metadata.hasPendingWrites) return;
      exists = s.exists;
      const changed = merge(s.exists ? s.data() : {});
      ready = true;
      if (Object.keys(dirty).length) { setState('saving'); schedule(100); } else if (!busy) setState('synced');
      if (changed) onChange('progress');
    }, () => { mine = null; setState('local'); });
  }
  async function saveModule(m) {
    if (shared) await shared.doc(m.id).set(m);
    modules = modules.filter((x) => x.id !== m.id).concat(m).sort((a, b) => a.made - b.made);
    keep(MODS, modules);
  }
  async function deleteModule(id) {
    if (shared) await shared.doc(id).delete();
    modules = modules.filter((x) => x.id !== id);
    keep(MODS, modules);
  }
  // The transfer code: progress and added modules, squeezed into letters and digits.
  const toText = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const toBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function exportCode() {
    const raw = new TextEncoder().encode(JSON.stringify({ progress, modules }));
    if (typeof CompressionStream === 'undefined') return 'AIFLY0.' + toText(raw);
    return 'AIFLY1.' + toText(await pipe(raw, new CompressionStream('deflate')));
  }
  // Keep only records of the expected shape: the code may be cut off or come from someone else.
  function tidy(p) {
    const out = empty(), plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
    const list = (a, f) => Array.isArray(a) && a.every(f);
    if (plain(p?.last) && typeof p.last.m === 'string' && typeof p.last.t === 'string' && p.last.ts > 0) out.last = { m: p.last.m, t: p.last.t, ts: p.last.ts };
    for (const [k, v] of Object.entries(plain(p?.topics) ? p.topics : {})) {
      if (!plain(v) || !(v.ts > 0)) continue;
      const t = { ts: v.ts }, o = v.round;
      if (v.pass > 0) t.pass = v.pass;
      if (typeof v.known === 'boolean') t.known = v.known;
      if (plain(o) && list(o.first, (x) => x === null || typeof x === 'boolean') && list(o.q, (i) => Number.isInteger(i) && i >= 0 && i < o.first.length) && Number.isInteger(o.at) && o.at >= 0 && o.at < o.q.length) t.round = { q: o.q, at: o.at, first: o.first, end: o.end === true };
      out.topics[k] = t;
    }
    for (const [k, v] of Object.entries(plain(p?.tasks) ? p.tasks : {})) if (plain(v) && v.ts > 0) out.tasks[k] = { ok: v.ok === true, ts: v.ts };
    return out;
  }
  async function importCode(text) {
    const m = text.replace(/\s/g, '').match(/AIFLY([01])\.([\w-]+)/);
    if (!m) throw new Error('no code');
    let raw = toBytes(m[2]);
    if (m[1] === '1') raw = await pipe(raw, new DecompressionStream('deflate'));
    const data = JSON.parse(new TextDecoder().decode(raw)), now = Date.now();
    const got = tidy(data.progress);
    for (const part of ['topics', 'tasks']) for (const v of Object.values(got[part])) v.ts = Math.min(v.ts, now);
    merge(got);
    dirty = { topics: { ...progress.topics }, tasks: { ...progress.tasks }, ...(progress.last ? { last: progress.last } : {}) };
    if (mine) { setState('saving'); schedule(300); }
    if (canAdd) for (const x of Array.isArray(data.modules) ? data.modules : []) if (/^u\w+$/.test(x?.id) && !modules.some((y) => y.id === x.id)) await saveModule(x);
    return { topics: Object.keys(got.topics).length, tasks: Object.keys(got.tasks).length };
  }
  addEventListener('online', () => { retries = 0; schedule(100); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (Object.keys(dirty).length) { retries = 0; schedule(100); } });
  return { progress, touch, connect, saveModule, deleteModule, exportCode, importCode, listen: (f) => { onChange = f; }, get modules() { return modules; }, get state() { return state; }, get canAdd() { return canAdd; } };
})();
