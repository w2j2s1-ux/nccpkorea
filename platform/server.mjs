// 시민참여기본법 플랫폼 서버. Node 18 이상이면 되고, 따로 설치할 것이 없다.
// 실행: node server.mjs   주소: http://localhost:8080
import http from 'node:http';
import { promises as fs, createReadStream, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(HERE, 'public'), DATA = process.env.DATA_DIR || path.join(HERE, 'data'), UP = path.join(DATA, 'uploads');
const PORT = +process.env.PORT || 8080, SECURE = process.env.HTTPS === '1', PROXY = process.env.PROXY === '1';
/* 서버가 나라 밖에 있을 때: PLACE='나라|지역|서비스 이름|회사 이름|연락 메일'. 신청할 때 따로 동의를 받는다. */
const PLACE = (a => (a[0] ? { country: a[0], area: a[1] || '', name: a[2] || '', host: a[3] || a[2] || '', mail: a[4] || '' } : null))(String(process.env.PLACE || '').split('|').map(x => x.trim()));
mkdirSync(UP, { recursive: true });
const FILE = path.join(DATA, 'db.json'), now = () => new Date().toISOString(), rid = p => p + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const EMPTY = { adminEnv: null, cfg: {}, items: {}, posts: [], comments: [], cheers: [], likes: {}, votes: {}, voted: {}, marks: {}, inbox: [], admin: null };
let db = existsSync(FILE) ? Object.assign(structuredClone(EMPTY), JSON.parse(readFileSync(FILE, 'utf8'))) : structuredClone(EMPTY);

/* 저장: 한 번에 하나씩, 새 파일에 쓴 뒤 바꿔치기한다. 날마다 백업을 남긴다. */
let chain = Promise.resolve();
function save() { chain = chain.then(async () => { const s = JSON.stringify(db), t = FILE + '.tmp'; await fs.writeFile(t, s, { mode: 0o600 }); await fs.rename(t, FILE); const b = path.join(DATA, 'backup-' + now().slice(0, 10) + '.json'); if (!existsSync(b)) { await fs.writeFile(b, s, { mode: 0o600 }); const old = (await fs.readdir(DATA)).filter(f => /^backup-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().slice(0, -30); for (const f of old) await fs.unlink(path.join(DATA, f)); } }).catch(e => console.error('저장 실패', e)); return chain; }

/* 통계: 날마다 숫자만 stats.json에 남긴다. 같은 사람인지 가리는 번호는 그날의 열쇠로 뒤섞어 두었다가 날이 바뀌면 지운다. 이름과 접속 주소는 적지 않는다.
   v 방문자, m 그 가운데 휴대폰, p 본 화면, d 내려받기, dv 내려받은 사람, w 화면마다, f 파일마다, r 들어온 곳마다, i 기간이 지나 지운 신청서 */
const SFILE = path.join(DATA, 'stats.json'), kst = t => new Date((t || Date.now()) + 324e5).toISOString().slice(0, 10), isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
let stats = { since: now(), days: {}, now: {} }, dirty = true;
if (existsSync(SFILE)) try { const x = JSON.parse(readFileSync(SFILE, 'utf8')); if (!isObj(x) || !isObj(x.days) || !isObj(x.now) || !x.since) throw new Error('모양이 다름'); stats = x; dirty = false; } catch (e) { console.error('통계 파일을 읽지 못해 새로 셉니다', e.message); try { renameSync(SFILE, path.join(DATA, 'stats-bad-' + Date.now() + '.json')); } catch (e2) { /* 옮기지 못해도 서버는 켠다 */ } }
function flush() { if (stats.now.day && stats.now.day !== kst()) { stats.now = {}; dirty = true; } if (!dirty) return chain; dirty = false; const s = JSON.stringify(stats); return chain = chain.then(async () => { await fs.writeFile(SFILE + '.tmp', s, { mode: 0o600 }); await fs.rename(SFILE + '.tmp', SFILE); }).catch(e => { dirty = true; console.error('통계 저장 실패', e); }); }
setInterval(flush, 6e4).unref(); flush();
const row = d => { dirty = true; return stats.days[d] = stats.days[d] || { v: 0, m: 0, p: 0, d: 0, dv: 0, w: {}, f: {}, r: {} }; };
const more = (o, k) => { if (!Object.hasOwn(o, k) && Object.keys(o).length >= 80) k = '그 밖'; o[k] = (Object.hasOwn(o, k) ? o[k] : 0) + 1; };
function first(me, bit) { const d = kst(); if (stats.now.day !== d) stats.now = { day: d, key: crypto.randomBytes(16).toString('hex'), seen: {} }; const S = stats.now.seen, k = crypto.createHmac('sha256', stats.now.key).update(me).digest('base64url').slice(0, 15), b = S[k] || 0; if (b & bit) return false; S[k] = b | bit; return true; }
const robot = ua => !ua || /(?<!cu)bot|\(compatible;|yeti|crawl|spider|slurp|scrap|preview|externalhit|headless|lighthouse|downloadmanager|dalvik|^(curl|wget|python|go-http|java|okhttp|axios|node|ruby|perl)/i.test(ua);
const APPS = [[/KAKAOTALK/i, '카카오톡'], [/NAVER\(inapp/i, '네이버'], [/FBAN|FBAV|FB_IAB/, '페이스북'], [/Instagram/, '인스타그램'], [/\bBAND\//, '밴드'], [/DaumApps/i, '다음'], [/\bLine\/\d/i, '라인']];
const SITES = [[/(^|\.)mail\.|android\.gm$/, '메일'], [/kakao/, '카카오톡'], [/band\.us$|android\.band$/, '밴드'], [/naver/, '네이버'], [/daum/, '다음'], [/google/, '구글'], [/facebook|(^|\.)fb\.com$/, '페이스북'], [/instagram/, '인스타그램'], [/(^|\.)(x|twitter)\.com$|^t\.co$/, '엑스'], [/youtu\.?be/, '유튜브'], [/telegram|^t\.me$/, '텔레그램'], [/notion/, '노션'], [/claude/, '클로드']];
function whence(h, ua, host) { h = String(h || '').toLowerCase().replace(/^(www|m)\./, ''); const a = APPS.find(x => x[0].test(ua)) || SITES.find(x => x[0].test(h)); return a ? a[1] : !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) || h.length > 60 || h === host.replace(/^www\./, '') ? '바로 들어옴' : h; }
/* 방문: 화면을 하나 열 때마다 브라우저가 알려 준다 */
function visit(me, v, ua, host) { const w = String(v.v || ''); if (!/^[a-z]{2,16}$/.test(w)) return; const D = row(kst()); D.p++; more(D.w, w); if (me && first(me, 1)) { D.v++; if (/Mobi|Android|iPhone|iPad/i.test(ua)) D.m++; more(D.r, whence(v.r, ua, host)); } }
/* 내려받기: 화면에 그림으로 보여 준 것은 빼고, 같은 사람이 같은 파일을 1분 안에 다시 받은 것은 한 번으로 센다 */
function taken(req, name, e, ip) {
  const h = req.headers, ua = String(h['user-agent'] || ''), to = h['sec-fetch-dest'], c = cookies(req), s = sess.get(c.cps), me = /^[a-f0-9]{32}$/.test(c.cpv || '') ? c.cpv : '';
  if (req.method !== 'GET' || robot(ua) || (s && s.until > Date.now()) || /^bytes=(?!0-)/.test(h.range || '') || /prefetch/.test(h['sec-purpose'] || h.purpose || '') || (/^(jpe?g|png|webp|gif)$/.test(e) && (!to || to === 'image'))) return;
  /* 카카오톡 같은 앱은 파일을 한 번 더 받으면서 번호를 빼놓기도 한다. 그때는 접속 주소와 브라우저로 견준다(적어 두지 않는다) */
  if (!limit(me || ip + ua, 'get ' + name, 1, 6e4)) return; if (me) limit(ip + ua, 'get ' + name, 1, 6e4);
  const D = row(kst()); D.d++; more(D.f, name); if (!me || first(me, 2)) D.dv++;
}
/* 참여: 글에 적힌 때를 보고 처음부터 센다. 신청서에는 방문 번호를 적지 않으므로 사람 수에 넣지 않는다 */
function joined() {
  const zero = () => ({ posts: 0, comments: 0, likes: 0, cheers: 0, votes: 0, inbox: 0, people: 0 }), days = {}, sum = zero(), who = new Map(), at = d => days[d] = days[d] || zero();
  const put = (k, t, u) => { t = typeof t === 'number' ? t : Date.parse(t); const d = t > 1e12 ? kst(t) : ''; sum[k]++; if (d) at(d)[k]++; if (u) who.set(d, (who.get(d) || new Set()).add(u)); };
  for (const x of db.posts) put('posts', x.at, x.u); for (const x of db.comments) put('comments', x.at, x.u); for (const x of db.cheers) put('cheers', x.at, x.u); for (const x of db.inbox) put('inbox', x.at);
  for (const u in db.likes) for (const k in db.likes[u]) put('likes', db.likes[u][k], u);
  for (const u in db.votes) for (const k in db.votes[u]) put('votes', (db.voted[u] || {})[k], u);
  for (const d in stats.days) if (stats.days[d].i) { at(d).inbox += stats.days[d].i; sum.inbox += stats.days[d].i; }
  const t = kst(), y = kst(Date.now() - 864e5), w = kst(Date.now() - 6 * 864e5), n = f => { const o = new Set(); for (const [d, s] of who) if (f(d)) for (const u of s) o.add(u); return o.size; };
  for (const [d, s] of who) if (d) at(d).people = s.size;
  return { days, sum: Object.assign(sum, { people: n(() => true) }), week: n(d => d >= w && d <= t), today: t, yesterday: y };
}

/* 관리자: 처음 켤 때 비밀번호를 만든다 */
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
function setPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); db.admin = { id: process.env.ADMIN_ID || (db.admin && db.admin.id) || 'admin', salt, hash: hash(pw, salt) }; return save(); }
/* ADMIN_PASSWORD를 정해 두면 그 비밀번호로 시작한다. 관리 화면에서 바꾼 뒤 같은 값으로 다시 켜도 바꾼 비밀번호가 남는다. */
const EPW = process.env.ADMIN_PASSWORD;
if (EPW && !(db.adminEnv && hash(EPW, db.adminEnv.salt) === db.adminEnv.hash)) { const salt = crypto.randomBytes(16).toString('hex'); db.adminEnv = { salt, hash: hash(EPW, salt) }; await setPw(EPW); }
/* 비밀번호를 잊었을 때: 서버를 끄고 NEW_PASSWORD=새비밀번호 node server.mjs --password */
if (process.argv.includes('--password')) { const n = process.env.NEW_PASSWORD || ''; if (n.length < 10) { console.error('새 비밀번호는 10글자 이상이어야 합니다.'); process.exit(1); } await setPw(n); console.log('비밀번호를 바꿨습니다. 아이디: ' + db.admin.id); process.exit(0); }
if (!db.admin) { const pw = crypto.randomBytes(9).toString('base64url'); await setPw(pw); console.log('\n관리자 아이디: ' + db.admin.id + '\n관리자 비밀번호: ' + pw + '\n로그인한 뒤 관리 > 설정에서 바꾸세요. 이 비밀번호는 다시 보여 주지 않습니다.\n'); }
const sess = new Map();

/* 신청서는 정한 기간이 지나면 저절로 지운다 */
async function purge() { const k = /(\d+)\s*(년|개월|달|일)/.exec(String(db.cfg.keep || '1년')); if (!k) return; const ms = +k[1] * { 년: 365, 개월: 30, 달: 30, 일: 1 }[k[2]] * 864e5, due = x => !(Date.now() - Date.parse(x.at) < ms), gone = db.inbox.filter(due); if (gone.length) { db.inbox = db.inbox.filter(x => !due(x)); for (const x of gone) { const r = row(kst(Date.parse(x.at))); r.i = (r.i || 0) + 1; } await save(); await flush(); }
  const old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); for (const f of await fs.readdir(DATA)) { const d = /^(?:backup|update)-(\d{4}-\d\d-\d\d)(?:-[0-9a-f]+)?\.json$/.exec(f); if (d && d[1] < old) await fs.unlink(path.join(DATA, f)).catch(() => {}); } }
await purge(); setInterval(purge, 432e5).unref();

/* 너무 많이 보내는 것을 막는다. 행사장처럼 여럿이 한 와이파이를 쓰는 때를 생각해 사람마다, 주소마다 따로 센다. */
const hits = new Map();
function limit(ip, k, max, ms) { const key = ip + '|' + k, t = Date.now(), a = (hits.get(key) || []).filter(x => t - x < ms); if (a.length >= max) return false; a.push(t); hits.set(key, a); return true; }
setInterval(() => { const t = Date.now(); for (const [k, a] of hits) if (!a.length || t - a[a.length - 1] > 36e5) hits.delete(k); for (const [k, s] of sess) if (s.until < t) sess.delete(k); }, 6e5).unref();

class Bad extends Error { constructor(m, c) { super(m); this.code = c || 400; } }
const str = (v, max, need, name) => { v = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim(); if (need && !v) throw new Bad(name + ' 칸을 채워 주세요.'); if (v.length > max) throw new Bad(name + ' 칸은 ' + max + '자까지 쓸 수 있어요.'); return v; };
const REG = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const reg = v => (REG.includes(v) ? v : '');
const body = (req, max) => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { no(new Bad('파일이나 글이 너무 커요.', 413)); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no); });
const json = async req => { try { return JSON.parse((await body(req, 3e5)).toString('utf8') || '{}'); } catch (e) { if (e instanceof Bad) throw e; throw new Bad('보낸 내용을 읽지 못했어요.'); } };
const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]));
const cookie = (k, v, age) => k + '=' + v + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (SECURE ? '; Secure' : '');
const COL = ['events', 'records', 'press', 'files', 'photos', 'orgs'], ST = ['접수', '검토', '답변', '반영'];

function state(me, admin) {
  const like = Object.create(null), votes = Object.create(null); for (const u in db.likes) for (const p in db.likes[u]) like[p] = (like[p] || 0) + 1;
  for (const u in db.votes) for (const q in db.votes[u]) { const n = db.votes[u][q]; (votes[q] = votes[q] || [])[n] = (votes[q][n] || 0) + 1; }
  for (const q in votes) votes[q] = Array.from(votes[q], x => x || 0);
  const mk = x => { const { u, ...r } = x; return Object.assign(r, db.marks[x.id] || {}, u === me ? { mine: true } : {}); }, see = x => admin || !(db.marks[x.id] || {}).off, by = (a, b) => b.at.localeCompare(a.at);
  return {
    cfg: db.cfg, items: Object.fromEntries(COL.map(c => [c, Object.values(db.items[c] || {}).map(x => (x.off && !admin ? { id: x.id, off: true } : x))])), votes, admin: admin || '',
    posts: db.posts.filter(see).sort(by).map(x => Object.assign(mk(x), { likes: like[x.id] || 0, comments: db.comments.filter(c => c.post === x.id && see(c)).map(mk) })),
    cheers: db.cheers.filter(see).sort(by).slice(0, 500).map(mk),
    mine: { likes: db.likes[me] || {}, votes: db.votes[me] || {}, posts: db.posts.filter(x => x.u === me).map(x => x.id) }
  };
}
const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', hwp: 'application/x-hwp', hwpx: 'application/hwp+zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip', csv: 'text/csv; charset=utf-8', txt: 'text/plain; charset=utf-8', html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2', ico: 'image/x-icon' };
const SAFE = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'hwp', 'hwpx', 'docx', 'xlsx', 'pptx', 'zip', 'csv', 'txt'];

async function api(req, res, p, ip) {
  const c = cookies(req), m = req.method; let me = /^[a-f0-9]{32}$/.test(c.cpv || '') ? c.cpv : ''; const set = [];
  if (!me) { me = crypto.randomBytes(16).toString('hex'); set.push(cookie('cpv', me, 31536000)); }
  const s = c.cps && sess.get(c.cps), admin = s && s.until > Date.now() ? s.id : '';
  const out = (o, code) => { res.writeHead(code || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(set.length ? { 'Set-Cookie': set } : {}) }); res.end(JSON.stringify(o)); };
  const isAdm = () => { if (!admin) throw new Bad('관리자로 로그인해 주세요.', 401); };
  if (m === 'GET' && p[0] === 'state') return out(state(me, admin));
  if (m !== 'GET' && req.headers['x-cp'] !== '1') throw new Bad('잘못된 요청이에요.', 403);
  if (p[0] === 'view' && m === 'POST') { const v = (await json(req)) || {}, ua = String(req.headers['user-agent'] || ''); if (!admin && !robot(ua) && limit(ip, 'view', 3000, 6e5)) visit(set.length ? '' : me, v, ua, String(req.headers.host || '').split(':')[0]); return out({ ok: true }); }
  if (m !== 'GET' && !admin && !limit(ip, 'all', 900, 6e5)) throw new Bad('잠시 쉬었다가 다시 해 주세요.', 429);
  const many = (k, a, b) => !admin && !(limit(me, k, a, 36e5) && limit(ip, k, b, 36e5));
  const trap = v => { if (v.hp) throw new Bad('보내지 못했어요.'); if (PLACE && !v.abroad) throw new Bad('글을 보관하는 곳에 동의해야 보낼 수 있어요.'); };

  if (p[0] === 'login' && m === 'POST') { if (!limit(ip, 'login', 8, 9e5)) throw new Bad('로그인을 여러 번 틀렸어요. 15분 뒤에 다시 해 주세요.', 429); const v = await json(req), ok = db.admin && String(v.id) === db.admin.id && crypto.timingSafeEqual(Buffer.from(hash(String(v.pw || ''), db.admin.salt), 'hex'), Buffer.from(db.admin.hash, 'hex')); if (!ok) throw new Bad('아이디나 비밀번호가 맞지 않아요.', 401); const k = crypto.randomBytes(24).toString('hex'); sess.set(k, { id: db.admin.id, until: Date.now() + 432e5 }); set.push(cookie('cps', k, 43200)); return out({ ok: true }); }
  if (p[0] === 'logout') { sess.delete(c.cps); set.push(cookie('cps', '', 0)); return out({ ok: true }); }

  if (p[0] === 'posts') {
    if (m === 'POST' && !p[1]) { const v = await json(req); trap(v); if (many('post', 6, 200)) throw new Bad('제안은 한 시간에 여섯 번까지 올릴 수 있어요.', 429); const x = { id: rid('p'), u: me, at: now(), topic: ['policy', 'talk', 'learn', 'civic'].includes(v.topic) ? v.topic : 'etc', region: reg(v.region), title: str(v.title, 60, 1, '제목'), problem: str(v.problem, 600, 0, '불편했던 점'), idea: str(v.idea, 1000, 1, '바꾸고 싶은 점'), name: str(v.name, 20, 1, '이름') }; db.posts.push(x); await save(); return out({ id: x.id }); }
    const x = db.posts.find(q => q.id === p[1]); if (!x) throw new Bad('찾는 제안이 없어요.', 404);
    if (m === 'DELETE' && !p[2]) { if (x.u !== me && !admin) throw new Bad('내가 쓴 제안만 지울 수 있어요.', 403); db.posts = db.posts.filter(q => q !== x); db.comments = db.comments.filter(q => q.post !== x.id); for (const u in db.likes) delete db.likes[u][x.id]; delete db.marks[x.id]; await save(); return out({ ok: true }); }
    if (m === 'POST' && p[2] === 'like') { const v = await json(req); db.likes[me] = db.likes[me] || {}; if (v.on) db.likes[me][x.id] = db.likes[me][x.id] || Date.now(); else delete db.likes[me][x.id]; await save(); return out({ ok: true }); }
    if (m === 'POST' && p[2] === 'comments') { const v = await json(req); trap(v); if (many('comment', 20, 300)) throw new Bad('댓글을 너무 많이 썼어요. 조금 뒤에 다시 해 주세요.', 429); db.comments.push({ id: rid('r'), post: x.id, u: me, at: now(), name: str(v.name, 20, 1, '이름'), text: str(v.text, 400, 1, '내용') }); await save(); return out({ ok: true }); }
  }
  if (p[0] === 'comments' && m === 'DELETE') { const x = db.comments.find(q => q.id === p[1]); if (!x) throw new Bad('찾는 댓글이 없어요.', 404); if (x.u !== me && !admin) throw new Bad('내가 쓴 댓글만 지울 수 있어요.', 403); db.comments = db.comments.filter(q => q !== x); await save(); return out({ ok: true }); }
  if (p[0] === 'cheers') {
    if (m === 'POST') { const v = await json(req); trap(v); if (many('cheer', 10, 400)) throw new Bad('잠시 뒤에 다시 해 주세요.', 429); db.cheers = db.cheers.filter(q => q.u !== me); db.cheers.push({ id: rid('c'), u: me, at: now(), name: str(v.name, 20, 1, '이름'), region: reg(v.region), text: str(v.text, 60, 1, '한마디') }); await save(); return out({ ok: true }); }
    if (m === 'DELETE') { const x = db.cheers.find(q => q.id === p[1]); if (!x || (x.u !== me && !admin)) throw new Bad('내가 쓴 응원만 지울 수 있어요.', 403); db.cheers = db.cheers.filter(q => q !== x); await save(); return out({ ok: true }); }
  }
  if (p[0] === 'votes' && m === 'POST') { const v = await json(req), id = str(v.id, 40, 1, '질문'), n = +v.n; if (!/^[\w-]+$/.test(id) || /^(__proto__|constructor|prototype)$/.test(id) || !Number.isInteger(n) || n < 0 || n > 7) throw new Bad('답을 다시 골라 주세요.'); db.votes[me] = db.votes[me] || {}; db.votes[me][id] = n; (db.voted[me] = db.voted[me] || {})[id] = Date.now(); await save(); return out({ ok: true }); }
  if (p[0] === 'inbox' && m === 'POST') { const v = await json(req); trap(v); if (!v.agree) throw new Bad('개인정보 동의 칸을 확인해 주세요.'); if (many('inbox', 6, 200)) throw new Bad('신청을 너무 많이 보냈어요. 조금 뒤에 다시 해 주세요.', 429); db.inbox.push({ id: rid('i'), at: now(), kind: str(v.kind, 20, 1, '종류'), name: str(v.name, 40, 1, '이름'), org: str(v.org, 60, 0, '단체 이름'), contact: str(v.contact, 80, 1, '연락처'), region: reg(v.region), text: str(v.text, 1000, 0, '하고 싶은 말'), agree: now(), ...(PLACE ? { abroad: PLACE.country } : {}) }); await save(); return out({ ok: true }); }

  if (p[0] === 'admin') {
    isAdm();
    if (p[1] === 'stats' && m === 'GET') return out({ since: stats.since, days: stats.days, join: joined() });
    if (p[1] === 'inbox') { if (m === 'GET') return out({ items: [...db.inbox].reverse() }); const x = db.inbox.find(q => q.id === p[2]); if (!x) throw new Bad('찾는 접수가 없어요.', 404); if (m === 'PATCH') { const v = await json(req); x.done = !!v.done; } else if (m === 'DELETE') db.inbox = db.inbox.filter(q => q !== x); await save(); return out({ ok: true }); }
    if (p[1] === 'marks' && m === 'PATCH') { const v = await json(req), id = str(p[2], 60, 1, '글'); if (!/^[\w-]+$/.test(id)) throw new Bad('잘못된 요청이에요.'); const k = db.marks[id] = db.marks[id] || {}; if ('off' in v) k.off = !!v.off; if (ST.includes(v.status)) k.status = v.status; if ('answer' in v) { k.answer = str(v.answer, 3000, 0, '답변'); k.answerAt = now(); } await save(); return out({ ok: true }); }
    if (p[1] === 'items' && COL.includes(p[2])) { const v = await json(req), id = str(v.id, 600, 1, '번호'); if (/^(__proto__|constructor|prototype)$/.test(id)) throw new Bad('잘못된 요청이에요.'); db.items[p[2]] = db.items[p[2]] || {}; if (m === 'PUT') db.items[p[2]][id] = Object.assign(v, { id, at: now() }); else if (m === 'DELETE') delete db.items[p[2]][id]; await save(); return out({ ok: true }); }
    if (p[1] === 'cfg' && m === 'PATCH') { const v = await json(req); for (const k of ['stageNow', 'orgCount', 'stageNote', 'keep', 'polls']) if (k in v) db.cfg[k] = v[k]; await save(); return out({ ok: true }); }
    if (p[1] === 'password' && m === 'POST') { const v = await json(req); if (hash(String(v.old || ''), db.admin.salt) !== db.admin.hash) throw new Bad('지금 비밀번호가 맞지 않아요.'); if (String(v.pw || '').length < 10) throw new Bad('새 비밀번호는 10글자 이상이어야 해요.'); await setPw(String(v.pw)); for (const k of [...sess.keys()]) if (k !== c.cps) sess.delete(k); return out({ ok: true }); }
    if (p[1] === 'upload' && m === 'POST') { const nm = new URL(req.url, 'http://x').searchParams.get('name') || '', ty = String(req.headers['content-type'] || '').split(';')[0]; let e = (nm.split('.').pop() || '').toLowerCase(); if (ty === 'image/jpeg') e = 'jpg'; if (!SAFE.includes(e)) throw new Bad('올릴 수 없는 파일 종류예요. PDF, HWP, 사진, 엑셀 같은 파일만 올릴 수 있어요.'); const b = await body(req, 4e7), f = rid('u') + '.' + e; await fs.writeFile(path.join(UP, f), b); return out({ url: 'uploads/' + f, size: b.length }); }
  }
  throw new Bad('찾는 주소가 없어요.', 404);
}

const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; font-src https://cdn.jsdelivr.net https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'";
/* 링크를 보냈을 때 보이는 그림과 설명 */
function headTags(req) {
  const h = String(req.headers.host || ''), at = (process.env.SITE_URL || (/^[\w.:-]+$/.test(h) ? (SECURE ? 'https://' : 'http://') + h : '')).replace(/\/$/, '').replace(/["<>]/g, '');
  const og = { type: 'website', title: '시민참여기본법 플랫폼', description: '나라와 동네의 일을 시민도 함께 정하자는 법이에요. 법안, 자료, 활동을 보고 내 생각도 제안해 보세요.', image: at + '/img/og.jpg', url: at + '/' };
  return Object.keys(og).map(k => '<meta property="og:' + k + '" content="' + og[k] + '">\n').join('') + '<meta name="twitter:card" content="summary_large_image">\n<link rel="icon" href="img/icon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="img/icon-180.png">\n';
}
const gz = new Map();
function send(req, res, h, b, key) {
  h.Vary = 'Accept-Encoding';
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { let z = key && gz.get(key); if (!z) { z = zlib.gzipSync(b); if (key) { if (gz.size > 40) gz.clear(); gz.set(key, z); } } b = z; h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = b.length; res.writeHead(200, h); res.end(req.method === 'HEAD' ? '' : b);
}
async function file(req, res, u, ip) {
  let base = PUB, rel = u === '/' ? '/index.html' : u; if (rel.startsWith('/uploads/')) { base = UP; rel = rel.slice(8); }
  const f = path.normalize(path.join(base, rel)); if (!f.startsWith(base + path.sep)) throw new Bad('찾는 화면이 없어요.', 404);
  const st = await fs.stat(f).catch(() => null); if (!st || !st.isFile()) throw new Bad('찾는 화면이 없어요.', 404);
  const e = path.extname(f).slice(1).toLowerCase(), h = { 'Content-Type': TYPES[e] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (e === 'html') { let t = await fs.readFile(f, 'utf8'); t = t.replace('<script src="js/data.js">', '<script>window.CP_SERVER=1' + (PLACE ? ';window.CP_PLACE=' + JSON.stringify(PLACE).replace(/</g, '\\u003c') : '') + '</script>\n<script src="js/data.js">'); t = t.replace('</head>', headTags(req) + '</head>'); h['Content-Security-Policy'] = CSP; h['Cache-Control'] = 'no-cache'; return send(req, res, h, Buffer.from(t), ''); }
  const nm = (base === UP ? 'uploads/' : '') + path.relative(base, f).split(path.sep).join('/'); if (/^(files|uploads)\//.test(nm)) taken(req, nm, e, ip);
  const tag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"'; h.ETag = tag; h['Cache-Control'] = /^(js|css)$/.test(e) ? 'no-cache' : 'public, max-age=604800'; if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
  if (/^(js|css|csv|txt|json)$/.test(e) && st.size < 4e6) return send(req, res, h, await fs.readFile(f), f + tag);
  h['Content-Length'] = st.size; res.writeHead(200, h); if (req.method === 'HEAD') return res.end(); createReadStream(f).pipe(res);
}
const web = http.createServer(async (req, res) => {
  const ip = (PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress || '';
  try { const u = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (u.startsWith('/api/')) return await api(req, res, u.slice(5).split('/').filter(Boolean), ip); if (req.method !== 'GET' && req.method !== 'HEAD') throw new Bad('잘못된 요청이에요.', 405); await file(req, res, u, ip); }
  catch (e) { const code = e instanceof Bad ? e.code : e instanceof URIError ? 400 : 500; if (code === 500) console.error(e); if (!res.headersSent) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: code === 500 ? '서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요.' : e.message })); } }
}).listen(PORT, process.env.HOST || undefined, () => console.log('열었습니다: http://localhost:' + PORT));
/* 끄라는 신호가 오면 받고 있던 글과 파일까지 마저 받고 끈다. 길어도 15초 */
process.on('SIGTERM', () => { const end = () => flush().then(() => process.exit(0)); web.close(end); web.closeIdleConnections(); setInterval(() => web.closeIdleConnections(), 300).unref(); setTimeout(end, 15e3).unref(); });
