import type { AiClient } from '../ai/client.js';

/**
 * Two layers: a local rule set (instant, offline, English + Hinglish), then an LLM check with a hard
 * 1.5s timeout. If the model is slow, down or unsure, the local verdict stands, so chat never stalls.
 */

// Roots are matched on a normalised copy (lowercase, leetspeak undone, separators removed).
const BLOCKED_ROOTS = [
  // English
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dickhead', 'slut', 'whore', 'motherfucker', 'retard', 'faggot', 'nigger', 'nigga',
  // Hinglish / Hindi (romanised)
  'madarchod', 'maderchod', 'bhenchod', 'behenchod', 'bhosdi', 'bhosda', 'chutiya', 'chutia', 'gandu', 'gaandu', 'harami', 'haramzada', 'haramkhor',
  'randi', 'lauda', 'lund', 'kutta', 'kutiya', 'saala', 'kamina', 'kameena', 'bsdk', 'mc', 'bc',
];
// Very short roots only count as whole words, so "bc" does not flag "abcd".
const WHOLE_WORD_ONLY = new Set(['mc', 'bc', 'lund', 'saala', 'kutta']);

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

/** Innocent words that contain a blocked root (the "Scunthorpe problem"). Removed before matching. */
const INNOCENT = ['scunthorpe', 'shiitake', 'cocktail', 'dickens', 'cassandra'];

export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[0134578@$!]/g, (c) => LEET[c] ?? c)
    .replace(/(.)\1{2,}/g, '$1$1'); // looooool -> lool
}

export type Verdict = { ok: true } | { ok: false; reason: 'profanity' | 'link' | 'spam' | 'ai' };

/** Local rules. Pure and synchronous. */
export function localCheck(text: string): Verdict {
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|io|net|org|ly|me|xyz)\b/i.test(text)) return { ok: false, reason: 'link' };
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 12 && letters === letters.toUpperCase() && text.length > 24) return { ok: false, reason: 'spam' }; // SHOUTING WALL
  if (/(.{1,4})\1{6,}/.test(text)) return { ok: false, reason: 'spam' };
  let norm = normalise(text);
  for (const w of INNOCENT) norm = norm.split(w).join(' ');
  const words = norm.split(/[^a-z]+/).filter(Boolean);
  const squashed = norm.replace(/[^a-z]/g, '');
  for (const root of BLOCKED_ROOTS) {
    if (WHOLE_WORD_ONLY.has(root)) {
      if (words.includes(root)) return { ok: false, reason: 'profanity' };
    } else if (squashed.includes(root)) {
      return { ok: false, reason: 'profanity' };
    }
  }
  return { ok: true };
}

const SYSTEM = `You are a chat moderator for a family-friendly live cricket fan chat (English and Hinglish).
Block: slurs, hate or harassment aimed at a person or group, threats, sexual content, doxxing, scams or spam.
Allow: banter, strong opinions about teams and players, cricket frustration, mild words like "damn".
Return JSON {"allowed": true|false}.`;

export async function moderate(ai: AiClient, text: string): Promise<Verdict> {
  const local = localCheck(text);
  if (!local.ok) return local;
  if (!ai.enabled) return local;
  const res = await ai.json<{ allowed: boolean }>(
    { system: SYSTEM, user: JSON.stringify({ message: text }), maxTokens: 20, temperature: 0 },
    (v) => (v && typeof (v as { allowed?: unknown }).allowed === 'boolean' ? (v as { allowed: boolean }) : null),
    { priority: 'high', timeoutMs: 1500 },
  );
  if (res && res.allowed === false) return { ok: false, reason: 'ai' };
  return { ok: true };
}
