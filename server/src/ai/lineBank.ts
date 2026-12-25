import type { Db } from '../db/index.js';
import type { AiClient } from './client.js';
import { validateCommentary, type BallFacts, type Lines } from './commentary.js';

/**
 * AI commentary for every ball on a free tier.
 *
 * The provider allows about 100 requests a day; the demo bowls about 34,000 balls. So the LLM is asked
 * once per KIND of ball (a dot, a four, a catch...) for a set of lines with placeholders, and each ball
 * fills one in with its own facts. No call is made per ball, so the feed never waits and never runs out.
 */
export const KINDS = ['dot', 'one', 'two', 'three', 'four', 'six', 'wide', 'noball', 'bye', 'legbye', 'bowled', 'caught', 'lbw', 'stumped', 'runout'] as const;
export type Kind = (typeof KINDS)[number];

const PER_CALL = 10;
export const TARGET = 20;
const KEY = 'linebank2';

const ABOUT: Record<Kind, string> = {
  dot: 'no run is scored. Say "no run" or "dot ball"',
  one: 'the batter scores {runs}. Use {runs}',
  two: 'the batter scores {runs}. Use {runs}',
  three: 'the batter scores {runs}. Use {runs}',
  four: 'the batter hits a FOUR. The word FOUR (en, hinglish) and चौका (hi) must appear',
  six: 'the batter hits a SIX. The word SIX (en, hinglish) and छक्का (hi) must appear',
  wide: 'a wide, {runs} added. Use the word wide and {runs}',
  noball: 'a no ball. Use the words "no ball"',
  bye: 'byes, {runs} added. Use the word byes and {runs}',
  legbye: 'leg byes, {runs} added. Use the words "leg byes" and {runs}',
  bowled: '{batter} is OUT, bowled. Hindi must contain विकेट or आउट',
  caught: '{batter} is OUT, caught by {fielder}. Hindi must contain विकेट or आउट',
  lbw: '{batter} is OUT, lbw. Hindi must contain विकेट or आउट',
  stumped: '{batter} is OUT, stumped by {fielder}. Hindi must contain विकेट or आउट',
  runout: '{batter} is OUT, run out. Hindi must contain विकेट or आउट',
};

export function kindOf(b: BallFacts): Kind | null {
  if (b.wicket) return b.extraType || b.runsBat ? null : (KINDS as readonly string[]).includes(b.wicket.kind) ? (b.wicket.kind as Kind) : null;
  if (b.extraType === 'noball') return b.runsBat ? null : 'noball'; // runs off a no-ball: the template states them
  if (b.extraType) return b.runsBat ? null : b.extraType;
  return ({ 0: 'dot', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 6: 'six' } as Record<number, Kind>)[b.runsBat] ?? null;
}

const LANGS = ['en', 'hi', 'hinglish'] as const;

/** Fills placeholders from the ball. Null if a line needs something this ball does not have (e.g. no fielder). */
export function fill(t: Lines, b: BallFacts): Lines | null {
  const n = b.runsBat + b.extras;
  const out = {} as Lines;
  for (const l of LANGS) {
    const facts: Record<string, string | undefined | null> = {
      batter: b.wicket ? b.wicket.playerOut : b.batter,
      bowler: b.bowler,
      fielder: b.wicket?.fielder,
      runs: l === 'hi' ? `${n} रन` : l === 'en' && n !== 1 ? `${n} runs` : `${n} run`,
    };
    let missing = false;
    out[l] = t[l].replace(/\{(\w+)\}/g, (_m, k: string) => { if (!facts[k]) missing = true; return facts[k] ?? ''; });
    if (missing) return null;
  }
  return out;
}

/** Details a ball record does not contain. A line that mentions one is inventing it. */
const INVENTED = /\b(covers?|mid[- ]?(on|off|wicket)|point|third man|fine leg|long[- ]?(on|off)|slips?|leg side|off side|off stump|leg stump|middle stump|yorker|bouncer|googly|doosra|full toss|half volley|short ball|swing(ing)?|seam|spin(ning)?|pace|kmph|pull(ed|s)?|hook(ed|s)?|sweeps?|swept|driv(e|es|en)|drove|cuts?|flick(ed|s)?|glanc(e|es|ed)|edg(e|ed|es)|crowd|stadium|fans|appeal|review|umpire|diving|century|fifty|hat-?trick|record|first|last|another|again)\b|कवर|यॉर्कर|बाउंसर|दर्शक|स्टेडियम|अंपायर/i;
const RUNS_CLAIM = /\b(singles?|doubles?|couple|brace|one|two|three|runs? (taken|added|scored))\b/i;

const probe = (k: Kind): BallFacts => {
  const wicket = ['bowled', 'caught', 'lbw', 'stumped', 'runout'].includes(k);
  const extra = (['wide', 'noball', 'bye', 'legbye'] as const).find((x) => x === k) ?? null;
  return {
    seq: 1, over: 40, ballInOver: 5, legal: k !== 'wide' && k !== 'noball', batter: 'Zed Batter', nonStriker: 'Yan Other', bowler: 'Quin Bowler',
    runsBat: { one: 1, two: 2, three: 3, four: 4, six: 6 }[k as string] ?? 0, extras: extra ? 1 : 0, extraType: extra,
    wicket: wicket ? { kind: k, playerOut: 'Zed Batter', fielder: 'Vic Fielder' } : null, score: null,
  };
};

const MUST: Partial<Record<Kind, RegExp>> = {
  dot: /\b(no run|dot)\b/i, wide: /\bwide\b/i, noball: /\bno[- ]?ball\b/i, bye: /\bbyes?\b/i, legbye: /\bleg[- ]?byes?\b/i,
  bowled: /\bbowled\b/i, caught: /\b(caught|catch)\b/i, lbw: /\blbw\b/i, stumped: /\bstump(ed|ing)\b/i, runout: /\brun[- ]?out\b/i,
};

/** A line enters the bank only if it is grounded for every ball of its kind. */
export function acceptLine(k: Kind, v: unknown): Lines | null {
  const o = v as Partial<Lines> | null;
  if (!o || LANGS.some((l) => typeof o[l] !== 'string')) return null;
  const t: Lines = { en: o.en!.trim(), hi: o.hi!.trim(), hinglish: o.hinglish!.trim() };
  const needsRuns = ['one', 'two', 'three', 'wide', 'bye', 'legbye'].includes(k);
  if (!t.en.startsWith('{bowler} to {batter}, ') || !t.hinglish.startsWith('{bowler} to {batter}, ') || !t.hi.startsWith('{bowler} की गेंद')) return null;
  for (const l of LANGS) {
    if (!t[l].includes('{batter}') || !t[l].includes('{bowler}')) return null;
    if (needsRuns !== t[l].includes('{runs}')) return null;
    if (/\d/.test(t[l]) || INVENTED.test(t[l]) || (/\{fielder\}/.test(t[l]) && k !== 'caught' && k !== 'stumped')) return null;
    if (l !== 'hi' && MUST[k] && !MUST[k]!.test(t[l])) return null;
    // Naming another way of getting out, or a run count in words, would contradict the ball.
    if (l !== 'hi' && MUST[k]) for (const other of ['bowled', 'caught', 'lbw', 'stumped', 'runout', 'wide', 'noball'] as Kind[]) if (other !== k && MUST[other]!.test(t[l].replace(/\{\w+\}/g, ''))) return null;
    if (l !== 'hi' && (needsRuns || k === 'dot') && RUNS_CLAIM.test(t[l].replace(/\{\w+\}/g, ''))) return null;
  }
  const filled = fill(t, probe(k));
  return filled && validateCommentary(filled, probe(k)) ? t : null;
}

const SYSTEM = `You are an experienced Indian cricket commentator writing ball-by-ball text for a live score app. You are told ONE kind of ball. Write ${PER_CALL} different lines for it.
Return JSON: {"lines":[{"en":"...","hi":"...","hinglish":"..."}, ...]}.

Format, always:
- en and hinglish start exactly with "{bowler} to {batter}, " and then a short comment of 3 to 10 words.
- hi (Devanagari) starts exactly with "{bowler} की गेंद, {batter} " and then a short comment.
- {bowler} and {batter} appear once each. {runs} already includes the word for runs ("2 runs"), so never write run or runs after it.

Style: how commentators really talk. Short, natural, idiomatic. Vary the energy. hinglish is everyday spoken Hindi in Latin letters, not a translation.
Good (dot): en "{bowler} to {batter}, no run, tight from the bowler." hi "{bowler} की गेंद, {batter} कोई रन नहीं बना पाए।" hinglish "{bowler} to {batter}, dot ball, bowler ne baandh ke rakha."
Good (four): en "{bowler} to {batter}, FOUR! That was struck beautifully." hi "{bowler} की गेंद, {batter} का शानदार चौका!" hinglish "{bowler} to {batter}, FOUR! Kya baat hai, gend seedha rope ke paar."
Good (runs): en "{bowler} to {batter}, {runs}, easily taken." hi "{bowler} की गेंद, {batter} ने आराम से {runs} लिए।" hinglish "{bowler} to {batter}, {runs}, aaram se le liye."
Bad: "{batter} meets {bowler}, the dot holds." Nobody says this.

You know nothing else about the ball. Never mention shot type, direction, field position, delivery type, speed, crowd, umpire, records, the score or earlier balls. Never write a digit, a real name or an emoji.`;

export class LineBank {
  private lines: Partial<Record<Kind, Lines[]>> = {};
  private timer: NodeJS.Timeout | null = null;
  private next = 0;

  size(): number {
    return KINDS.reduce((n, k) => n + (this.lines[k]?.length ?? 0), 0);
  }
  covered(): number {
    return KINDS.filter((k) => this.lines[k]?.length).length;
  }

  /** The AI-written line for this ball, or null when the bank has none for its kind yet. */
  lineFor(b: BallFacts): Lines | null {
    const k = kindOf(b);
    const list = k ? this.lines[k] : undefined;
    if (!list?.length) return null;
    for (let i = 0; i < list.length; i++) {
      const filled = fill(list[(b.seq * 7 + i) % list.length], b);
      const ok = filled && validateCommentary(filled, b);
      if (ok) return ok;
    }
    return null;
  }

  add(k: Kind, raw: unknown): number {
    const list = Array.isArray(raw) ? raw : [];
    const have = (this.lines[k] ??= []);
    let added = 0;
    for (const v of list) {
      const t = acceptLine(k, v);
      if (!t || have.length >= TARGET || have.some((h) => h.en === t.en)) continue;
      have.push(t);
      added++;
    }
    return added;
  }

  async load(db: Db): Promise<void> {
    const { rows } = await db.query<{ value: Partial<Record<Kind, unknown[]>> }>('SELECT value FROM kv WHERE key=$1', [KEY]);
    // Checked again on load, so tightening the rules also cleans lines saved earlier.
    for (const k of KINDS) this.add(k, rows[0]?.value?.[k]);
  }

  /** One request for the kind that has the fewest lines. Missing kinds come first. */
  async grow(db: Db, ai: AiClient): Promise<number> {
    const short = KINDS.filter((k) => (this.lines[k]?.length ?? 0) < TARGET);
    if (!short.length || !ai.enabled) return 0;
    const min = Math.min(...short.map((k) => this.lines[k]?.length ?? 0));
    const pool = short.filter((k) => (this.lines[k]?.length ?? 0) === min);
    const k = pool[this.next++ % pool.length]; // move on if one kind keeps failing
    const got = await ai.json<unknown[]>(
      { system: SYSTEM, user: JSON.stringify({ ball: ABOUT[k] }), maxTokens: 2200, temperature: 0.9 },
      (v) => (Array.isArray((v as { lines?: unknown })?.lines) ? (v as { lines: unknown[] }).lines : null),
      { priority: 'low', timeoutMs: 25_000, budget: 'lines' },
    );
    const added = got ? this.add(k, got) : 0;
    if (added) {
      await db.query(
        `INSERT INTO kv (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
        [KEY, JSON.stringify(this.lines)],
      );
    }
    if (got) console.log(`[lines] ${k}: kept ${added} of ${got.length}`);
    return added;
  }

  /** Fills the bank in the background, slowly enough for the per-minute token limit. */
  start(db: Db, ai: AiClient, everyMs = 45_000): void {
    const run = async () => {
      try {
        await this.grow(db, ai);
      } catch (e) {
        console.warn('[lines]', (e as Error).message);
      }
      this.timer = setTimeout(() => void run(), everyMs);
      this.timer.unref?.();
    };
    void run();
  }
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
  }
}

export const lineBank = new LineBank();
