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
  geminiApiKey?: string;
  geminiModel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  let jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) {
    jwtSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[config] JWT_SECRET not set: using a random per-boot secret (tokens reset on restart)');
  }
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
    groqModel: env.GROQ_MODEL?.trim() || 'llama-3.1-8b-instant',
    geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash',
  };
}
