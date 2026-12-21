#!/usr/bin/env node
/**
 * Demo/load helper: N bot fans sign up (or log in) and predict every open over.
 * usage: node scripts/predict-bots.mjs <baseUrl> [bots=6] [seconds=120] [matchId=demo]
 */
import WebSocket from 'ws';

const [base = 'http://localhost:3000', nBots = '6', secs = '120', matchId = 'demo'] = process.argv.slice(2);
const ws = base.replace(/^http/, 'ws');
const BUCKETS = ['0-5', '6-10', '11+'];
const NAMES = ['Aarav Menon', 'Diya Kapoor', 'Kabir Shah', 'Meera Nair', 'Rohan Iyer', 'Sana Qureshi', 'Vikram Rao', 'Zoya Khan', 'Ishaan Roy', 'Tara Bose'];

async function auth(i) {
  const email = `bot${i}@krikbuzz.test`;
  const password = 'botpass-12345';
  const name = NAMES[i % NAMES.length];
  let r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (r.status === 401) r = await fetch(`${base}/api/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, name }) });
  return (await r.json()).token;
}

const tokens = await Promise.all(Array.from({ length: Number(nBots) }, (_, i) => auth(i)));
let sent = 0, ok = 0;
const sock = new WebSocket(`${ws}/ws?matchId=${matchId}`);
sock.on('message', async (raw) => {
  const m = JSON.parse(String(raw));
  if (m.type !== 'phase' || m.state !== 'open') return;
  for (const t of tokens) {
    // stagger a little so it looks like real fans
    setTimeout(async () => {
      const bucket = BUCKETS[Math.floor(Math.random() * 3)];
      const r = await fetch(`${base}/api/matches/${matchId}/predictions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ innings: m.innings, over: m.over, bucket }) });
      sent++; if (r.status === 201) ok++;
    }, Math.random() * 6000);
  }
});
sock.on('open', () => console.log(`${tokens.length} bots predicting on ${matchId} for ${secs}s`));
setTimeout(() => { console.log(`sent ${sent}, accepted ${ok}`); process.exit(0); }, Number(secs) * 1000);
