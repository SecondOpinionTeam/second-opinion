import { z } from 'zod';

const settingsSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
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
