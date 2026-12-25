import crypto from 'node:crypto';

export interface Config {
  port: number;
  nodeEnv: string;
  databaseUrl?: string;
  jwtSecret: string;
  adminEmail?: string;
  adminPassword?: string;
  aiProvider: 'groq' | 'gemini' | 'none';
  groqApiKey?: string;
  groqModel: string;
  groqBackupModel: string;
  geminiApiKey?: string;
  geminiModel: string;
  redisUrl?: string;
  /** CricketData.org key: enables the real-matches score card. */
  cricketApiKey?: string;
  vapid?: { publicKey: string; privateKey: string; subject: string };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  let jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) {
    jwtSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[config] JWT_SECRET not set: using a random per-boot secret (tokens reset on restart)');
  }
  const vapidPub = env.VAPID_PUBLIC_KEY?.trim();
  const vapidPriv = env.VAPID_PRIVATE_KEY?.trim();
  const ai = (env.AI_PROVIDER ?? 'none').toLowerCase();
  return {
    port: Number(env.PORT ?? 3000),
    nodeEnv: env.NODE_ENV ?? 'development',
    databaseUrl: env.DATABASE_URL,
    jwtSecret,
    adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase() || undefined,
    adminPassword: env.ADMIN_PASSWORD || undefined,
    aiProvider: ai === 'groq' || ai === 'gemini' ? ai : 'none',
    groqApiKey: env.GROQ_API_KEY?.trim() || undefined,
    groqModel: env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
    groqBackupModel: env.GROQ_BACKUP_MODEL?.trim() || 'openai/gpt-oss-120b',
    geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash',
    redisUrl: env.REDIS_URL?.trim() || undefined,
    cricketApiKey: env.CRICKET_API_KEY?.trim() || undefined,
    vapid: vapidPub && vapidPriv ? { publicKey: vapidPub, privateKey: vapidPriv, subject: env.VAPID_SUBJECT?.trim() || 'mailto:admin@krikbuzz.example' } : undefined,
  };
}
