import type { Scoreboard } from '@krik/shared';
import type { AiClient } from './client.js';

/** The only facts commentary may use. Built from a ball, nothing else. */
export interface BallFacts {
  seq: number;
  over: number; // 0-based
  ballInOver: number;
  legal: boolean;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  wicket: { kind: string; playerOut: string; fielder?: string | null } | null;
  score?: Pick<Scoreboard, 'runs' | 'wkts'> | null;
}

export interface Lines { en: string; hi: string; hinglish: string }
export type CommentaryValue = Lines & { source: 'ai' | 'template' };

const pick = <T,>(arr: readonly T[], seq: number): T => arr[seq % arr.length];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const KIND_EN: Record<string, string> = { bowled: 'bowled', caught: 'caught', lbw: 'lbw', stumped: 'stumped', runout: 'run out', hitwicket: 'hit wicket' };
const KIND_HI: Record<string, string> = { bowled: 'बोल्ड', caught: 'कैच आउट', lbw: 'एलबीडब्ल्यू', stumped: 'स्टंप आउट', runout: 'रन आउट', hitwicket: 'हिट विकेट' };
const KIND_HG: Record<string, string> = { bowled: 'bowled', caught: 'catch out', lbw: 'lbw', stumped: 'stumped', runout: 'run out', hitwicket: 'hit wicket' };

/** Deterministic, instant, three languages. Every ball gets one at append time. */
export function templateCommentary(b: BallFacts): Lines {
  const { bowler: bo, batter: ba, seq } = b;
  const head = `${bo} to ${ba}`;
  if (b.wicket) {
    const w = b.wicket;
    const by = w.fielder && (w.kind === 'caught' || w.kind === 'runout' || w.kind === 'stumped') ? ` (${w.fielder})` : '';
    return {
      en: `${head}, OUT! ${w.playerOut} ${KIND_EN[w.kind] ?? w.kind}${by}.`,
      hi: `${bo} की गेंद पर ${w.playerOut} ${KIND_HI[w.kind] ?? w.kind}${by}! विकेट गिरा।`,
      hinglish: `${head}, OUT! ${w.playerOut} ${KIND_HG[w.kind] ?? w.kind}${by}. Wicket gaya!`,
    };
  }
  if (b.extraType === 'wide') {
    return { en: `${head}, wide. ${plural(b.extras, 'run', 'runs')} added.`, hi: `${bo} की वाइड गेंद, ${b.extras} रन जुड़े।`, hinglish: `${head}, wide. ${b.extras} run extra.` };
  }
  if (b.extraType === 'noball') {
    const off = b.runsBat ? ` ${plural(b.runsBat, 'run', 'runs')} off the bat.` : '';
    return { en: `${head}, no ball!${off}`, hi: `${bo} की नो-बॉल!${b.runsBat ? ` बल्ले से ${b.runsBat} रन।` : ''}`, hinglish: `${head}, no ball!${b.runsBat ? ` Bat se ${b.runsBat} run.` : ''}` };
  }
  if (b.extraType) {
    const bye = b.extraType === 'bye';
    return { en: `${head}, ${bye ? 'byes' : 'leg byes'}, ${plural(b.extras, 'run', 'runs')}.`, hi: `${bo} की गेंद पर ${bye ? 'बाई' : 'लेग बाई'} से ${b.extras} रन।`, hinglish: `${head}, ${bye ? 'byes' : 'leg byes'}, ${b.extras} run.` };
  }
  if (b.runsBat === 6) {
    return {
      en: pick([`${head}, SIX! Launched over the rope.`, `${head}, SIX! That is out of here.`, `${head}, SIX! Clean strike.`], seq),
      hi: `${bo} की गेंद पर ${ba} का शानदार छक्का!`,
      hinglish: pick([`${head}, SIX! Seedha stands mein.`, `${head}, SIX! Kya shot hai.`], seq),
    };
  }
  if (b.runsBat === 4) {
    return {
      en: pick([`${head}, FOUR! Races away to the boundary.`, `${head}, FOUR! Pierces the gap.`, `${head}, FOUR! Timed to perfection.`], seq),
      hi: `${bo} की गेंद पर ${ba} का चौका!`,
      hinglish: pick([`${head}, FOUR! Boundary paar.`, `${head}, FOUR! Gap mein se nikal gaya.`], seq),
    };
  }
  if (b.runsBat === 0) {
    return { en: pick([`${head}, no run.`, `${head}, defended.`, `${head}, dot ball.`], seq), hi: `${bo} की गेंद पर ${ba}, कोई रन नहीं।`, hinglish: `${head}, dot ball.` };
  }
  return {
    en: pick([`${head}, ${plural(b.runsBat, 'run', 'runs')}.`, `${head}, worked away for ${plural(b.runsBat, 'run', 'runs')}.`], seq),
    hi: `${bo} की गेंद पर ${ba} ने ${b.runsBat} रन लिए।`,
    hinglish: `${head}, ${b.runsBat} run.`,
  };
}

/* ---------------------------------------------------------------------------------------------- */
/* Validation: a generated line may only use facts present in the ball.                           */

const names = (b: BallFacts): Set<string> => {
  const set = new Set<string>();
  for (const full of [b.batter, b.nonStriker, b.bowler, b.wicket?.playerOut, b.wicket?.fielder]) {
    for (const part of (full ?? '').split(/\s+/)) if (part) set.add(part.toLowerCase());
  }
  return set;
};

const allowedNumbers = (b: BallFacts): Set<string> => {
  const s = new Set<string>([String(b.runsBat), String(b.extras), String(b.runsBat + b.extras), String(b.over + 1), String(b.ballInOver), `${b.over + 1}.${b.ballInOver}`]);
  if (b.score) {
    s.add(String(b.score.runs));
    s.add(String(b.score.wkts));
    s.add(`${b.score.runs}/${b.score.wkts}`);
  }
  return s;
};

const MAX_LEN = 220;

/** Words that may start with a capital without being a name (sentence starts, cricket nouns). */
const COMMON = new Set(['out', 'six', 'four', 'wide', 'no', 'ball', 'what', 'a', 'an', 'the', 'that', 'this', 'it', 'wicket', 'boundary', 'dot', 'bat', 'seedha', 'kya', 'bat', 'one', 'two', 'three', 'single', 'double', 'drive', 'cut', 'pull']);

export function validateLine(text: unknown, b: BallFacts, opts: { latin: boolean }): string | null {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  if (!t || t.length > MAX_LEN) return null;
  // Numbers: every digit run must come from the ball (or the score right after it).
  const nums = t.match(/\d+(?:[./]\d+)?/g) ?? [];
  const okNums = allowedNumbers(b);
  for (const n of nums) if (!okNums.has(n)) return null;
  const lower = t.toLowerCase();
  // Meaning: must not claim events that did not happen.
  const claimsOut = /\b(out(?! of)|wicket|bowled|lbw|stumped|run out|caught)\b/.test(lower) || /(आउट|विकेट|बोल्ड)/.test(t);
  if (claimsOut && !b.wicket) return null;
  if (b.wicket && !claimsOut) return null;
  const six = /\b(six|sixer)\b/.test(lower) || /छक्का/.test(t);
  const four = /\b(four|boundary)\b/.test(lower) || /चौका/.test(t);
  if (six && b.runsBat !== 6) return null;
  if (four && b.runsBat < 4) return null;
  if (!six && b.runsBat === 6 && !b.extraType) return null;
  if (!four && !six && b.runsBat === 4 && !b.extraType && !/boundary/i.test(t)) return null;
  // Names: capitalised words that are not the first word of a sentence must be known names.
  if (opts.latin) {
    const known = names(b);
    const sentences = t.split(/(?<=[.!?])\s+/);
    for (const s of sentences) {
      const words = s.replace(/[(),.!?:;"]/g, ' ').split(/\s+/).filter(Boolean);
      words.forEach((w, i) => {
        if (i === 0 && !known.has(w.toLowerCase())) return;
        if (/^[A-Z][a-z]+/.test(w) && !known.has(w.toLowerCase()) && !COMMON.has(w.toLowerCase()) && !/^[A-Z]+$/.test(w)) {
          (words as string[]).push('\u0000bad');
        }
      });
      if (words.includes('\u0000bad')) return null;
    }
  }
  return t;
}

export function validateCommentary(v: unknown, b: BallFacts): Lines | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const en = validateLine(o.en, b, { latin: true });
  const hi = validateLine(o.hi, b, { latin: false });
  const hinglish = validateLine(o.hinglish, b, { latin: true });
  return en && hi && hinglish ? { en, hi, hinglish } : null;
}

const SYSTEM = `You write one-sentence live cricket commentary. You are given ONE ball as JSON.
Use ONLY the facts in that JSON: player names exactly as given, the runs, extras and wicket shown. Never add other players, scores, stats, records, or numbers.
Return JSON: {"en": "...", "hi": "...", "hinglish": "..."}.
en = lively English, hi = Hindi in Devanagari, hinglish = Hindi in Latin letters. Max 20 words each. Plain text, no emojis.`;

/** Ask the model for a nicer version. Returns null on any failure: the template stays. */
export async function upgradeCommentary(ai: AiClient, b: BallFacts): Promise<Lines | null> {
  if (!ai.enabled) return null;
  const facts = {
    over: `${b.over + 1}.${b.ballInOver}`,
    bowler: b.bowler,
    batter: b.batter,
    runsOffBat: b.runsBat,
    extras: b.extras,
    extraType: b.extraType,
    wicket: b.wicket,
    scoreAfterBall: b.score ? `${b.score.runs}/${b.score.wkts}` : undefined,
  };
  return ai.json({ system: SYSTEM, user: JSON.stringify(facts), maxTokens: 220, temperature: 0.7 }, (v) => validateCommentary(v, b), {
    priority: 'low',
    timeoutMs: 2000,
  });
}

/** Spend the free-tier budget where it matters: every big moment, plus roughly one routine ball in three. */
export function worthUpgrading(b: BallFacts): boolean {
  return !!b.wicket || b.runsBat >= 4 || b.extraType !== null || b.seq % 3 === 0;
}
