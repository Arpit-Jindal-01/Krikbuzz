import type { Db } from '../db/index.js';
import type { AiClient } from './client.js';
import { validateCommentary, validateLine, type BallFacts, type Lines } from './commentary.js';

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

const B = '{bowler} to {batter}, ';
const H = '{bowler} की गेंद, {batter} ';
/** What the model is told about each kind, with one model answer in the exact format. */
export const ABOUT: Record<Kind, { ball: string; words: string; example: Lines }> = {
  dot: { ball: 'No run is scored.', words: 'en must say "no run" or "dot ball"; hinglish must say "dot ball" or "no run"; hi must say कोई रन नहीं', example: { en: `${B}no run, tight from the bowler.`, hi: `${H}कोई रन नहीं बना पाए।`, hinglish: `${B}dot ball, bowler ne baandh ke rakha.` } },
  one: { ball: 'The batter takes a single.', words: 'use {runs}', example: { en: `${B}{runs}, easily taken.`, hi: `${H}ने आराम से {runs} लिया।`, hinglish: `${B}{runs}, aaram se le liya.` } },
  two: { ball: 'The batters run two.', words: 'use {runs}', example: { en: `${B}{runs}, well judged.`, hi: `${H}ने तेज़ी से {runs} लिए।`, hinglish: `${B}{runs}, badhiya bhaage dono.` } },
  three: { ball: 'The batters run three.', words: 'use {runs}', example: { en: `${B}{runs}, brilliant hustle.`, hi: `${H}ने भागकर {runs} लिए।`, hinglish: `${B}{runs}, kya bhaage hain dono!` } },
  four: { ball: 'The batter hits a four.', words: 'en and hinglish must say FOUR; hi must say चौका', example: { en: `${B}FOUR! That was struck beautifully.`, hi: `${H}का शानदार चौका!`, hinglish: `${B}FOUR! Kya baat hai, seedha rope ke paar.` } },
  six: { ball: 'The batter hits a six.', words: 'en and hinglish must say SIX; hi must say छक्का', example: { en: `${B}SIX! That is a monster hit.`, hi: `${H}का ज़बरदस्त छक्का!`, hinglish: `${B}SIX! Kya maara hai bhai.` } },
  wide: { ball: 'The bowler bowls a wide.', words: 'use {runs} and the word wide (hi: वाइड)', example: { en: `${B}wide, {runs} to the total.`, hi: `${H}के लिए वाइड, {runs} जुड़ गए।`, hinglish: `${B}wide, {runs} muft mein.` } },
  noball: { ball: 'The bowler bowls a no ball.', words: 'en and hinglish must say "no ball"; hi must say नो बॉल', example: { en: `${B}no ball! The bowler has overstepped.`, hi: `${H}के सामने नो बॉल!`, hinglish: `${B}no ball! Bowler se galti ho gayi.` } },
  bye: { ball: 'The batters run byes.', words: 'use {runs} and the word byes (hi: बाई)', example: { en: `${B}byes, {runs} added.`, hi: `${H}को बाई के {runs} मिले।`, hinglish: `${B}byes, {runs} mil gaye.` } },
  legbye: { ball: 'The batters run leg byes.', words: 'use {runs} and the words "leg byes" (hi: लेग बाई)', example: { en: `${B}leg byes, {runs} added.`, hi: `${H}को लेग बाई के {runs} मिले।`, hinglish: `${B}leg byes, {runs} mil gaye.` } },
  bowled: { ball: 'The batter is OUT, bowled.', words: 'en and hinglish must say bowled; hi must say बोल्ड', example: { en: `${B}OUT! Bowled him, what a moment.`, hi: `${H}बोल्ड! बड़ा विकेट गिरा।`, hinglish: `${B}OUT! Bowled, danda ukhaad diya.` } },
  caught: { ball: 'The batter is OUT, caught by {fielder}.', words: 'use {fielder}; en must say caught; hinglish must say caught or catch; hi must say विकेट or आउट', example: { en: `${B}OUT! Caught by {fielder}.`, hi: `${H}आउट! {fielder} ने कैच लपका।`, hinglish: `${B}OUT! {fielder} ne catch pakad liya.` } },
  lbw: { ball: 'The batter is OUT, lbw.', words: 'en and hinglish must say lbw; hi must say आउट', example: { en: `${B}OUT! Trapped lbw.`, hi: `${H}एलबीडब्ल्यू आउट!`, hinglish: `${B}OUT! Lbw, seedha saamne.` } },
  stumped: { ball: 'The batter is OUT, stumped by {fielder}.', words: 'use {fielder}; en and hinglish must say stumped; hi must say आउट', example: { en: `${B}OUT! Stumped by {fielder}, sharp work.`, hi: `${H}स्टंप आउट! {fielder} ने मौका नहीं छोड़ा।`, hinglish: `${B}OUT! Stumped, {fielder} ne mauka nahi chhoda.` } },
  runout: { ball: 'The batter is OUT, run out.', words: 'en and hinglish must say "run out"; hi must say रन आउट', example: { en: `${B}OUT! Run out, disaster for the batting side.`, hi: `${H}रन आउट! बड़ा झटका।`, hinglish: `${B}OUT! Run out, taalmel bigad gaya.` } },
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
const INVENTED = /\b(covers?|mid[- ]?(on|off|wicket)|point|third man|fine leg|long[- ]?(on|off)|slips?|leg side|off side|off stump|leg stump|middle stump|yorker|bouncer|googly|doosra|full toss|half volley|short ball|swing(ing)?|seam|spin(ning)?|pace|kmph|pull(ed|s)?|hook(ed|s)?|sweeps?|swept|driv(e|es|en)|drove|cuts?|flick(ed|s)?|glanc(e|es|ed)|edg(e|ed|es)|crowd|stadium|fans|appeal|review|umpire|diving|century|fifty|hat-?trick|record|first|last|another|again|low|high|line|lengths?)\b|नीच[ाे]|ऊँच[ाे]|लाइन|लेंथ|कवर|यॉर्कर|बाउंसर|दर्शक|स्टेडियम|अंपायर/i;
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

const NEEDS_RUNS: Kind[] = ['one', 'two', 'three', 'wide', 'bye', 'legbye'];

/** Why a line may not enter the bank, or null if it is grounded for every ball of its kind. */
export function rejectReason(k: Kind, v: unknown): string | null {
  const o = v as Partial<Lines> | null;
  if (!o || LANGS.some((l) => typeof o[l] !== 'string')) return 'missing language';
  const needsRuns = NEEDS_RUNS.includes(k);
  for (const l of LANGS) {
    const t = o[l]!.trim();
    const words = t.replace(/\{\w+\}/g, '');
    if (!(l === 'hi' ? t.startsWith('{bowler} की गेंद') : t.startsWith(B)) || !t.includes('{batter}')) return `${l}: format`;
    if (needsRuns !== t.includes('{runs}')) return `${l}: {runs} ${needsRuns ? 'missing' : 'not allowed'}`;
    if (/\d/.test(t)) return `${l}: digit`;
    const invented = t.match(INVENTED);
    if (invented) return `${l}: invented "${invented[0]}"`;
    if (t.includes('{fielder}') && k !== 'caught' && k !== 'stumped') return `${l}: {fielder} not allowed`;
    if (l === 'hi') {
      if (/\{runs\}\s*(अतिरिक्त\s*)?रन/.test(t)) return 'hi: run repeated';
      continue;
    }
    if (MUST[k] && !MUST[k]!.test(t)) return `${l}: event not named`;
    // {runs} already says "run": "1 run extra runs", "1 run, simple run".
    if (needsRuns && /\bruns?\b/i.test(words)) return `${l}: run repeated`;
    if (needsRuns && /\{runs\} (leg )?byes?\b/i.test(t)) return `${l}: word order`;
    // Naming another event, or a run count in words, would contradict the ball.
    for (const other of ['bowled', 'caught', 'lbw', 'stumped', 'runout', 'wide', 'noball'] as Kind[]) if (other !== k && MUST[other]!.test(words)) return `${l}: names ${other}`;
    if ((needsRuns || k === 'dot') && RUNS_CLAIM.test(words)) return `${l}: run count in words`;
  }
  const filled = fill(o as Lines, probe(k));
  for (const l of LANGS) if (!filled || !validateLine(filled[l], probe(k), { latin: l !== 'hi' })) return `${l}: facts check`;
  return null;
}

export function acceptLine(k: Kind, v: unknown): Lines | null {
  if (rejectReason(k, v)) return null;
  const o = v as Lines;
  return { en: o.en.trim(), hi: o.hi.trim(), hinglish: o.hinglish.trim() };
}

const SYSTEM = `You are an experienced Indian cricket commentator writing ball-by-ball text for a live score app. You are told ONE kind of ball. Write ${PER_CALL} different lines for it.
Return JSON: {"lines":[{"en":"...","hi":"...","hinglish":"..."}, ...]}.

Format, always:
- en and hinglish start exactly with "{bowler} to {batter}, " and then a short comment of 3 to 10 words.
- hi (Devanagari) starts exactly with "{bowler} की गेंद, {batter} " and then a short comment.
- {bowler} and {batter} appear once each. Use another placeholder only if "words" tells you to. {runs} is already the full phrase "1 run" or "2 runs", so never write run or runs yourself.
- Every line must obey "words", in every language. "example" shows the exact format: write new lines, do not copy it.

Style: how commentators really talk. Short, natural, idiomatic. Vary the energy. hinglish is everyday spoken Hindi in Latin letters, not a translation.
Bad: "{batter} meets {bowler}, the dot holds." Nobody says this.

You know nothing else about the ball. Never mention shot type, direction, field position, delivery type, speed, crowd, umpire, records, the score or earlier balls. Never write a digit, a real name or an emoji.`;

export class LineBank {
  private lines: Partial<Record<Kind, Lines[]>> = {};
  private timer: NodeJS.Timeout | null = null;
  private next = 0;
  /** Latest reason a line was refused, per kind. */
  readonly rejected: Partial<Record<Kind, string>> = {};

  size(): number {
    return KINDS.reduce((n, k) => n + (this.lines[k]?.length ?? 0), 0);
  }
  missing(): Kind[] {
    return KINDS.filter((k) => !this.lines[k]?.length);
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
      const why = rejectReason(k, v);
      if (why) this.rejected[k] = why;
      const t = why ? null : acceptLine(k, v);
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
      { system: SYSTEM, user: JSON.stringify(ABOUT[k]), maxTokens: 2200, temperature: 0.9 },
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
