import { z } from 'zod';

const settingsSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  SUPABASE_INTERNAL_URL: z.url({ protocol: /^https?$/ }),
  // Not a secret. The website uses the same one.
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  // Scrambles the emails we count codes for.
  CODE_LIMIT_SECRET: z.string().min(32),
  // Proves that Supabase is the one asking us to send a code.
  EMAIL_HOOK_SECRET: z.base64().min(32),
  // The email service, and who our emails come from.
  SMTP_URL: z.url({ protocol: /^smtps?$/ }),
  EMAIL_FROM: z.string().min(1),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
});

export type Settings = z.infer<typeof settingsSchema>;

// Names every setting that is missing or wrong, but never prints a value: it could be a password.
export function readSettings(env: NodeJS.ProcessEnv): Settings {
  const result = settingsSchema.safeParse(env);
  if (result.success) return result.data;

  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  const problems = names.map((name) => `${name} is ${env[name] ? 'not valid' : 'missing'}`);
  throw new Error(`${problems.join('. ')}. See .env.example.`);
}
