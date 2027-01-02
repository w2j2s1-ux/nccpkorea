/* 저장소. 같은 화면이 세 곳에서 똑같이 움직인다.
   1) 도메인 서버(server.mjs): window.CP_SERVER가 있으면 /api에 저장한다. 누구나 제안·참여할 수 있다.
   2) Claude 페이지: claude.use('db')에 저장한다. 함께 쓰는 사람으로 초대받은 사람만 쓸 수 있다.
   3) 둘 다 없으면 쓴 글을 복사해 메일로 보내게 한다. */
(function () {
  'use strict';
  const subs = [], D = window.CP_DATA;
  const S = window.CP_STORE = {
    mode: window.CP_SERVER ? 'server' : 'static', ready: false, canWrite: false, admin: false, canUpload: false, who: '', dl: null,
    items: {}, posts: [], cheers: [], votes: {}, mine: { likes: {}, votes: {}, posts: [], cheer: '' }, cfg: {}
  };
  const COL = ['events', 'records', 'press', 'files', 'photos', 'orgs'];
  COL.forEach(c => { S.items[c] = []; });
  const tell = why => subs.forEach(f => { try { f(why); } catch (e) { setTimeout(() => { throw e; }); } });
  S.on = f => { subs.push(f); };
  S.newId = p => (p || 'n') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const now = () => new Date().toISOString(), copy = x => JSON.parse(JSON.stringify(x));
  const fail = (m, e) => { const x = new Error(m); x.cause = e; return x; };

  /* 기본 자료 위에 관리자가 고치거나 더한 자료를 덮는다 */
  const idOf = { events: x => x.id, records: x => x.id, press: x => x.u, files: x => x.i, orgs: x => x.n, photos: x => x.id };
  S.list = (c, all) => {
    const m = new Map(); (c === 'photos' ? [] : D[c] || []).forEach(x => m.set(idOf[c](x), Object.assign({ id: idOf[c](x), base: true }, x)));
    (S.items[c] || []).forEach(x => { const b = m.get(x.id); m.set(x.id, Object.assign({}, b, x, { base: !!b, changed: !!b })); });
    return [...m.values()].filter(x => all || !x.off);
  };

  /* ───── 1) 도메인 서버 ───── */
  if (S.mode === 'server') {
    const api = async (path, o) => {
      o = o || {}; let r;
      const h = Object.assign({ 'X-CP': '1' }, o.json !== undefined ? { 'Content-Type': 'application/json' } : {}, o.headers);
      try { r = await fetch('api/' + path, { method: o.method || (o.json !== undefined || o.body ? 'POST' : 'GET'), credentials: 'same-origin', headers: h, body: o.json !== undefined ? JSON.stringify(o.json) : o.body, keepalive: !!o.keep }); }
      catch (e) { throw fail('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', e); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 401 && S.admin) { S.admin = false; tell('me'); } throw fail(j.error || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
      return j;
    };
    const take = j => { COL.forEach(c => { S.items[c] = (j.items || {})[c] || []; }); S.posts = j.posts || []; S.cheers = j.cheers || []; S.votes = j.votes || {}; S.mine = j.mine || S.mine; S.cfg = j.cfg || {}; S.admin = !!j.admin; S.who = j.admin || ''; S.canUpload = S.admin; };
    S.load = async () => { try { take(await api('state')); S.canWrite = true; } catch (e) { S.canWrite = false; S.why = e.message; } S.ready = true; tell('*'); };
    const act = async (path, o) => { const j = await api(path, o); await S.load(); return j; };
    S.post = async v => (await act('posts', { json: v })).id;
    S.unpost = id => act('posts/' + id, { method: 'DELETE', json: {} });
    S.like = (id, on) => act('posts/' + id + '/like', { json: { on } });
    S.comment = (id, v) => act('posts/' + id + '/comments', { json: v });
    S.uncomment = id => act('comments/' + id, { method: 'DELETE', json: {} });
    S.cheer = v => act('cheers', { json: v });
    S.uncheer = id => act('cheers/' + id, { method: 'DELETE', json: {} });
    S.vote = (id, n) => act('votes', { json: { id, n } });
    S.send = async (kind, v) => { await api('inbox', { json: Object.assign({ kind }, v) }); return true; };
    S.login = async (id, pw) => { await api('login', { json: { id, pw } }); await S.load(); return S.admin; };
    S.logout = () => act('logout', { json: {} });
    S.passwd = (old, pw) => api('admin/password', { json: { old, pw } });
    S.inbox = async () => (await api('admin/inbox')).items;
    S.stats = () => api('admin/stats');
    /* 어떤 화면을 열었는지 알린다. 답은 기다리지 않는다 */
    S.seen = (v, r) => { api('view', { json: { v, r }, keep: true }).catch(() => {}); };
    S.desk = (id, m) => api('admin/inbox/' + id, { method: 'PATCH', json: m });
    S.unbox = id => api('admin/inbox/' + id, { method: 'DELETE', json: {} });
    S.mark = (id, m) => act('admin/marks/' + id, { method: 'PATCH', json: m });
    S.save = (c, d) => act('admin/items/' + c, { method: 'PUT', json: d });
    S.drop = (c, id) => act('admin/items/' + c, { method: 'DELETE', json: { id } });
    S.setCfg = m => act('admin/cfg', { method: 'PATCH', json: m });
    S.upload = async (blob, name) => { const j = await api('admin/upload?name=' + encodeURIComponent(name || 'file'), { body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream' } }); return { url: j.url, size: j.size }; };
    S.start = () => { S.load(); document.addEventListener('visibilitychange', () => { if (!document.hidden) S.load(); }); };
    return;
  }

  /* ───── 2) Claude 페이지 ───── */
  let db = null, as = null, uid = '', people = {}, marks = {}, me = null, chain = Promise.resolve();
  const need = () => { if (!db) throw fail('지금은 저장할 수 없어요. Claude에 로그인한 뒤 다시 열어 주세요.'); return db; };
  const why = e => { const c = e && e.code; return fail(c === 'invalid_argument' || c === 'permission_denied' ? '저장할 권한이 없거나 글이 너무 길어요.' : c === 'quota_exceeded' ? '저장 공간이 가득 찼어요. 쓰지 않는 사진이나 글을 지워 주세요.' : '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', e); };
  const write = f => { const p = chain.then(async () => { need(); try { return await f(); } catch (e) { throw e.cause ? e : why(e); } }); chain = p.catch(() => {}); return p; };
  const arr = o => Object.entries(o || {}).filter(x => x[1]).map(([id, v]) => Object.assign({}, v, { id }));

  function build() {
    const like = {}, votes = {}, posts = [], cms = {}, cheers = [];
    Object.entries(people).forEach(([u, p]) => {
      Object.keys(p.likes || {}).forEach(k => { if (p.likes[k]) like[k] = (like[k] || 0) + 1; });
      Object.entries(p.votes || {}).forEach(([k, n]) => { if (Number.isInteger(n) && n >= 0 && n < 12) { (votes[k] = votes[k] || [])[n] = ((votes[k] || [])[n] || 0) + 1; } });
      arr(p.posts).forEach(x => posts.push(Object.assign(x, { mine: u === uid })));
      arr(p.comments).forEach(x => (cms[x.post] = cms[x.post] || []).push(Object.assign(x, { mine: u === uid })));
      if (p.cheer && p.cheer.text) cheers.push(Object.assign({}, p.cheer, { id: 'c' + u, mine: u === uid }));
    });
    const seen = x => !(marks[x.id] || {}).off || S.admin, mk = x => Object.assign(x, marks[x.id] || {});
    const by = (a, b) => String(b.at).localeCompare(String(a.at));
    S.posts = posts.filter(seen).map(mk).sort(by).map(x => Object.assign(x, { likes: like[x.id] || 0, comments: (cms[x.id] || []).filter(seen).map(mk).sort(by).reverse() }));
    S.cheers = cheers.filter(seen).map(mk).sort(by); S.votes = votes;
    const m = people[uid] || {}; S.mine = { likes: m.likes || {}, votes: m.votes || {}, posts: Object.keys(m.posts || {}), cheer: m.cheer ? 'c' + uid : '' };
  }
  /* 내 문서는 나만 고친다. 가장 새 내용을 읽은 뒤에 고쳐 쓴다. */
  const mine = f => write(async () => {
    if (!uid) throw fail('로그인 정보를 확인하지 못했어요. 화면을 새로 고쳐 주세요.');
    const ref = db.doc('people/' + uid), s = await ref.get(); if (!s.exists && s.metadata.fromCache) throw fail('저장소가 아직 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.');
    const d = s.exists ? copy(s.data()) : {}; const out = f(d); await ref.set(d); people[uid] = d; S.canWrite = true; build(); tell('board'); return out;
  });
  S.post = v => mine(d => { const id = S.newId('p'); d.posts = d.posts || {}; d.posts[id] = Object.assign({ at: now() }, v); return id; });
  S.unpost = id => mine(d => { if (d.posts) delete d.posts[id]; });
  S.like = (id, on) => mine(d => { d.likes = d.likes || {}; if (on) d.likes[id] = true; else delete d.likes[id]; });
  S.comment = (id, v) => mine(d => { d.comments = d.comments || {}; d.comments[S.newId('r')] = Object.assign({ at: now(), post: id }, v); });
  S.uncomment = id => mine(d => { if (d.comments) delete d.comments[id]; });
  S.cheer = v => mine(d => { d.cheer = Object.assign({ at: now() }, v); });
  S.uncheer = () => mine(d => { delete d.cheer; });
  S.vote = (id, n) => mine(d => { d.votes = d.votes || {}; d.votes[id] = n; });
  S.send = (kind, v) => write(async () => {
    if (!uid) throw fail('로그인 정보를 확인하지 못했어요.');
    const ref = db.doc('inbox/' + uid), s = await ref.get(); if (!s.exists && s.metadata.fromCache) throw fail('저장소가 아직 응답하지 않아요.');
    const d = s.exists ? copy(s.data()) : {}; d.items = d.items || {}; d.items[S.newId('i')] = Object.assign({ kind, at: now() }, v); await ref.set(d); return true;
  });
  const boxOf = {};
  S.inbox = async () => {
    need(); try {
      const [a, b] = await Promise.all([db.collection('inbox').get(), db.collection('desk').get()]), mk = {}; b.docs.forEach(d => { mk[d.id] = d.data(); });
      return a.docs.flatMap(d => arr((d.data() || {}).items).map(x => { boxOf[x.id] = d.id; return Object.assign(x, mk[x.id] || {}); })).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    } catch (e) { throw why(e); }
  };
  S.desk = (id, m) => write(async () => { const r = db.doc('desk/' + id), s = await r.get(); await r.set(Object.assign(s.exists ? copy(s.data()) : {}, m)); });
  /* 신청서를 지우면 원본에서 정말로 지운다 */
  S.unbox = id => write(async () => { const u = boxOf[id]; if (u) { const r = db.doc('inbox/' + u), s = await r.get(); if (s.exists) { const d = copy(s.data()); if (d.items) delete d.items[id]; await r.set(d); } } await db.doc('desk/' + id).delete().catch(() => {}); });
  S.mark = (id, m) => write(async () => { const d = Object.assign({}, marks[id], m); await db.doc('marks/' + id).set(d); marks[id] = d; build(); tell('board'); });
  const key = (c, id) => { let h = 5381; for (const ch of String(id)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return c + '-' + h.toString(36) + '-' + String(id).replace(/[^A-Za-z0-9]/g, '').slice(-24); };
  S.save = (c, d) => write(async () => { const x = Object.assign(copy(d), { c, at: now() }); delete x.base; delete x.changed; await db.doc('items/' + key(c, d.id)).set(x); S.items[c] = S.items[c].filter(y => y.id !== d.id).concat(x); tell('items'); });
  S.drop = (c, id) => write(async () => { await db.doc('items/' + key(c, id)).delete(); S.items[c] = S.items[c].filter(y => y.id !== id); tell('items'); });
  S.setCfg = m => write(async () => { const d = Object.assign({}, S.cfg, m); await db.doc('conf/site').set(d); S.cfg = d; tell('*'); });
  S.upload = async (blob) => { if (!as) throw fail('파일을 올릴 권한이 없어요.'); try { const r = await as.upload(blob); return { url: r.url, size: r.sizeBytes }; } catch (e) { throw fail((e && e.message) || '파일을 올리지 못했어요.', e); } };

  S.start = async function () {
    for (let i = 0; i < 8 && !(window.claude && typeof window.claude.use === 'function'); i++) await new Promise(r => setTimeout(r, 150));
    const cl = window.claude; if (!cl || typeof cl.use !== 'function') { S.ready = true; tell('*'); return; }
    S.inClaude = true;
    const use = n => Promise.resolve().then(() => cl.use(n)).catch(() => null);
    use('downloads').then(d => { S.dl = d; S.dlDone = true; tell('dl'); });
    const pu = use('user'), pd = use('db'), pa = use('assets');
    /* 로그인하지 않은 화면에서는 답이 늦게 온다. 먼저 보여 주고 나중에 이어 붙인다. */
    const slow = setTimeout(() => { if (!S.ready) { S.ready = true; tell('*'); } }, 5000);
    const user = await pu; let can = null;
    if (user) {
      S.admin = !!(await user.canEdit().catch(() => false)); uid = user.id ? (await user.id().catch(() => null)) || '' : '';
      can = typeof user.can === 'function' ? await user.can('data.write').catch(() => null) : null;
    }
    db = await pd; as = await pa; S.canUpload = !!as && S.admin; S.admin = S.admin && !!db;
    S.mode = db ? 'claude' : 'static'; S.canWrite = !!(db && uid && can !== false);
    clearTimeout(slow); if (!db) { S.ready = true; tell('*'); return; }
    const lost = () => { S.ready = true; tell('*'); };
    const t = setTimeout(lost, 10000);
    db.collection('people').onSnapshot(s => { people = {}; s.docs.forEach(d => { people[d.id] = copy(d.data()) || {}; }); clearTimeout(t); S.ready = true; build(); tell('board'); }, lost);
    db.collection('marks').onSnapshot(s => { marks = {}; s.docs.forEach(d => { marks[d.id] = copy(d.data()) || {}; }); build(); tell('board'); }, () => {});
    db.collection('items').onSnapshot(s => { COL.forEach(c => { S.items[c] = []; }); s.docs.forEach(d => { const x = copy(d.data()); if (x && S.items[x.c]) S.items[x.c].push(x); }); tell('items'); }, () => {});
    db.doc('conf/site').onSnapshot(s => { S.cfg = s.exists ? copy(s.data()) : {}; tell('*'); }, () => {});
    tell('me');
  };
})();
