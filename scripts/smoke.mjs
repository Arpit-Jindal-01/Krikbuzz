#!/usr/bin/env node
/**
 * Contract smoke test against a running deployment.
 *   node scripts/smoke.mjs https://krikbuzz-production.up.railway.app
 * Creates one throwaway fan account (smoke-<time>@krikbuzz.test). Exits 1 on any failure.
 */
const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
let failed = 0;
const ok = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  ${extra}`}`);
  if (!cond) failed++;
};
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json };
};

const h = await call('GET', '/api/health');
ok('GET /api/health', h.status === 200 && h.json?.status === 'ok');

const email = `smoke-${Date.now()}@krikbuzz.test`;
const bad = await call('POST', '/api/auth/signup', { body: { email: 'nope', password: 'x', name: '' } });
ok('signup validation -> 400 with {error, code}', bad.status === 400 && bad.json?.code);
const su = await call('POST', '/api/auth/signup', { body: { email, password: 'smoke-pass-123', name: 'Smoke Test', role: 'admin' } });
ok('signup -> token, role is always fan', su.status === 201 && su.json?.token && su.json.user.role === 'fan', JSON.stringify(su.json));
const token = su.json?.token;
const dup = await call('POST', '/api/auth/signup', { body: { email, password: 'smoke-pass-123', name: 'Smoke Test' } });
ok('duplicate email -> 409', dup.status === 409);
const li = await call('POST', '/api/auth/login', { body: { email, password: 'smoke-pass-123' } });
ok('login -> token', li.status === 200 && !!li.json?.token);
ok('wrong password -> 401', (await call('POST', '/api/auth/login', { body: { email, password: 'wrong-pass-1' } })).status === 401);
ok('GET /api/me needs auth', (await call('GET', '/api/me')).status === 401);
ok('GET /api/me', (await call('GET', '/api/me', { token })).json?.user?.email === email);

const ms = await call('GET', '/api/matches');
const live = ms.json?.matches?.find((m) => m.id === 'demo');
ok('GET /api/matches includes live demo', ms.status === 200 && live?.status === 'live');
const one = await call('GET', '/api/matches/demo');
ok('GET /api/matches/:id -> {match, squads}', one.status === 200 && one.json?.match?.id === 'demo' && !!one.json?.squads);
const last = one.json?.match?.lastSeq ?? 0;
const balls = await call('GET', `/api/matches/demo/balls?since=${Math.max(0, last - 20)}`);
const seqs = (balls.json?.balls ?? []).map((b) => b.seq);
ok('balls?since returns ascending seq > since', seqs.length > 0 && seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1) && seqs[0] > Math.max(0, last - 20));
ok('ball shape', balls.json?.balls?.[0]?.type === 'ball' && Number.isInteger(balls.json.balls[0].seq));
ok('unknown match -> 404', (await call('GET', '/api/matches/nope')).status === 404);

// WebSocket: hello, live balls, replay of missed balls.
const ws = (query) => new Promise((resolve) => {
  const msgs = [];
  const s = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?${query}`);
  s.onmessage = (e) => msgs.push(JSON.parse(e.data));
  s.onerror = () => resolve({ msgs, s });
  setTimeout(() => resolve({ msgs, s }), 7000);
});
const since = Math.max(0, last - 5);
const w = await ws(`matchId=demo&since=${since}`);
w.s.close();
const wb = w.msgs.filter((m) => m.type === 'ball');
ok('WS hello', w.msgs.some((m) => m.type === 'hello'));
ok('WS replays missed balls in order, then live', wb.length >= 5 && wb.every((m, i) => i === 0 || m.seq === wb[i - 1].seq + 1) && wb[0].seq === since + 1, `got ${wb.map((b) => b.seq)}`);

const pr = await call('POST', '/api/matches/demo/predictions', { token, body: { innings: 1, over: 0, bucket: '0-5' } });
ok('predictions: valid shape handled (201/400/409/423)', [201, 400, 409, 423].includes(pr.status) && (pr.status === 201 || pr.json?.code), JSON.stringify(pr));
ok('predictions: invalid bucket -> 400', (await call('POST', '/api/matches/demo/predictions', { token, body: { innings: 1, over: 0, bucket: '99' } })).status === 400);
ok('predictions need auth', (await call('POST', '/api/matches/demo/predictions', { body: { innings: 1, over: 0, bucket: '0-5' } })).status === 401);
const lb = await call('GET', '/api/matches/demo/leaderboard');
ok('GET leaderboard', lb.status === 200 && Array.isArray(lb.json?.top));

const c1 = await call('POST', '/api/matches/demo/chat', { token, body: { text: 'smoke test hello' } });
ok('chat post -> 201', c1.status === 201, JSON.stringify(c1));
const cm = await call('POST', '/api/matches/demo/chat', { token, body: { text: 'you are a bastard' } });
ok('chat moderation -> 422', cm.status === 422 && cm.json?.code, JSON.stringify(cm));
let limited = 0;
for (let i = 0; i < 6; i++) if ((await call('POST', '/api/matches/demo/chat', { token, body: { text: `rate ${i}` } })).status === 429) limited++;
ok('chat rate limit -> 429 (5 per 10s)', limited >= 1);
const cl = await call('GET', '/api/matches/demo/chat');
ok('GET chat', cl.status === 200 && Array.isArray(cl.json?.messages));

const a = await call('POST', '/api/matches/demo/ask', { token, body: { question: 'Who is the top scorer?' } });
ok('ask -> answer + receipts', a.status === 200 && typeof a.json?.answer === 'string' && Array.isArray(a.json.receipts) && a.json.refused === false, JSON.stringify(a));
const r = await call('POST', '/api/matches/demo/ask', { token, body: { question: 'Who will win the next World Cup?' } });
ok('ask refuses out-of-scope', r.status === 200 && r.json?.refused === true);
ok('ask needs auth', (await call('POST', '/api/matches/demo/ask', { body: { question: 'score?' } })).status === 401);

ok('simulate without token -> 401', (await call('POST', '/api/matches/demo/simulate', { body: { action: 'pause' } })).status === 401);
ok('simulate as fan -> 403', (await call('POST', '/api/matches/demo/simulate', { token, body: { action: 'pause' } })).status === 403);
const st = await call('GET', '/api/me/stats', { token });
ok('GET /api/me/stats', st.status === 200 && st.json?.stats?.points === 0);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nALL CONTRACT CHECKS PASSED');
process.exit(failed ? 1 : 0);
