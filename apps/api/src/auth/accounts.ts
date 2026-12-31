import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';

const personSchema = z.object({ id: z.uuid(), email: z.string() });

export type Person = z.infer<typeof personSchema>;

// Asks the accounts service (Supabase) who a sign-in belongs to.
export class Accounts {
  constructor(
    private readonly url: string,
    private readonly key: string,
  ) {}

  // Returns the person, or null if the sign-in is made up, expired or signed out.
  async personOf(token: string): Promise<Person | null> {
    try {
      const response = await fetch(new URL('/auth/v1/user', this.url), {
        headers: { apikey: this.key, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error(`The accounts service answered ${response.status}`);
      return personSchema.parse(await response.json());
    } catch (cause) {
      throw new ServiceUnavailableException({ code: 'ACCOUNTS_UNAVAILABLE' }, { cause });
    }
  }
}
