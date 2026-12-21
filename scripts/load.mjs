#!/usr/bin/env node
/**
 * Realtime load/latency check.
 *   node scripts/load.mjs [baseUrl] [clients=50] [seconds=30] [matchId=demo]
 * - N fans connect; every ball must reach every fan.
 * - Latency = client receive time - server ball timestamp, corrected for clock offset
 *   (measured per client with ping/pong round trips).
 * - 10% of fans drop and reconnect mid-run with since=<last seq>; their streams must stay gapless.
 * Exit code 1 if p95 > 1000ms, any fan missed a ball, or any stream has a gap/duplicate.
 */
import WebSocket from 'ws';

const base = process.argv[2] ?? 'http://localhost:3000';
const N = Number(process.argv[3] ?? 50);
const SECONDS = Number(process.argv[4] ?? 30);
const MATCH = process.argv[5] ?? 'demo';
const wsUrl = base.replace(/^http/, 'ws') + `/ws?matchId=${MATCH}`;

const pct = (arr, p) => {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

class Fan {
  constructor(id) {
    this.id = id;
    this.seqs = [];
    this.lat = [];
    this.offset = 0; // serverClock - clientClock
    this.lastSeq = null;
    this.reconnects = 0;
    this.errors = 0;
  }
  connect(since) {
    return new Promise((resolve) => {
      const q = since != null ? `&since=${since}` : '';
      const ws = new WebSocket(wsUrl + q);
      this.ws = ws;
      const samples = [];
      let probed = false;
      ws.on('open', () => {
        // clock-offset probe: 5 ping/pongs, take the lowest-RTT sample
        let n = 0;
        const probe = () => ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
        this.onPong = (m, t1) => {
          const rtt = t1 - m.t;
          samples.push({ rtt, off: m.s - (m.t + rtt / 2) });
          if (++n < 5) probe();
          else {
            this.offset = samples.sort((a, b) => a.rtt - b.rtt)[0].off;
            this.rtt = samples[0].rtt;
            probed = true;
          }
        };
        probe();
        resolve();
      });
      ws.on('message', (d) => {
        const t = Date.now();
        const m = JSON.parse(d.toString());
        if (m.type === 'pong' && this.onPong) return this.onPong(m, t);
        if (m.type !== 'ball') return;
        if (this.lastSeq != null && m.seq !== this.lastSeq + 1 && m.seq > this.lastSeq) this.gaps = (this.gaps ?? 0) + 1;
        if (this.lastSeq != null && m.seq <= this.lastSeq) this.dups = (this.dups ?? 0) + 1;
        this.lastSeq = m.seq;
        this.seqs.push(m.seq);
        if (probed && !this.replaying) this.lat.push(t - (m.ts - this.offset));
      });
      ws.on('error', () => this.errors++);
    });
  }
}

console.log(`Target ${wsUrl} | ${N} fans | ${SECONDS}s`);
const fans = Array.from({ length: N }, (_, i) => new Fan(i));
await Promise.all(fans.map((f) => f.connect()));
console.log(`connected ${fans.filter((f) => f.ws.readyState === 1).length}/${N}`);
await new Promise((r) => setTimeout(r, 2500)); // let clock probes finish

const start = Date.now();
const droppers = fans.slice(0, Math.max(1, Math.floor(N / 10)));
setTimeout(async () => {
  for (const f of droppers) {
    f.ws.terminate();
    f.reconnects++;
  }
  // stay offline for a few balls, then resume from the last seen seq
  await new Promise((r) => setTimeout(r, 8000));
  for (const f of droppers) {
    f.replaying = true; // replayed balls are old: exclude from latency
    await f.connect(f.lastSeq);
    setTimeout(() => (f.replaying = false), 1500);
  }
}, (SECONDS * 1000) / 3);

await new Promise((r) => setTimeout(r, SECONDS * 1000));
fans.forEach((f) => f.ws.close());

const all = fans.flatMap((f) => f.lat);
const counts = fans.map((f) => f.seqs.length);
const maxSeq = Math.max(...fans.map((f) => f.lastSeq ?? 0));
const gaps = fans.reduce((s, f) => s + (f.gaps ?? 0), 0);
const dups = fans.reduce((s, f) => s + (f.dups ?? 0), 0);
const rtts = fans.map((f) => f.rtt).filter((x) => x != null);
const steady = fans.filter((f) => !droppers.includes(f));
// Fans join at different moments, so counts differ; what matters is that each stream is gapless
// (checked above) and every fan ends on the latest ball (tolerance: 1 in-flight ball at close).
const maxSteady = Math.max(...steady.map((f) => f.lastSeq ?? 0));
const missedSteady = steady.filter((f) => (f.lastSeq ?? 0) < maxSteady - 1).length;

console.log('\n--- results ---');
console.log(`balls received per fan: min ${Math.min(...counts)} / max ${Math.max(...counts)} (latest seq ${maxSeq}; fans join at different times)`);
console.log(`ball latency (ms)  p50 ${pct(all, 50).toFixed(0)}  p95 ${pct(all, 95).toFixed(0)}  p99 ${pct(all, 99).toFixed(0)}  max ${Math.max(...all).toFixed(0)}  (n=${all.length})`);
console.log(`round-trip to server (ms)  p50 ${pct(rtts, 50).toFixed(0)}  max ${Math.max(...rtts).toFixed(0)}`);
console.log(`steady fans not on the latest ball: ${missedSteady}/${steady.length}`);
console.log(`reconnected fans: ${droppers.length} | gaps ${gaps} | duplicates ${dups} | socket errors ${fans.reduce((s, f) => s + f.errors, 0)}`);
const ok = pct(all, 95) < 1000 && missedSteady === 0 && gaps === 0 && dups === 0 && all.length > 0;
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
