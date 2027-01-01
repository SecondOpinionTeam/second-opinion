import { createHmac } from 'node:crypto';
import { type DataSource, EntitySchema, LessThan } from '@second-opinion/database';

const minute = 60_000;
const hour = 60 * minute;
export const codesPerHour = 3;

type CodeLimitRow = { id: string; sentAt: Date[]; expiresAt: Date };

export const codeLimitRows = new EntitySchema<CodeLimitRow>({
  name: 'code_limits',
  columns: {
    id: { type: 'text', primary: true },
    sentAt: { name: 'sent_at', type: 'timestamptz', array: true },
    expiresAt: { name: 'expires_at', type: 'timestamptz' },
  },
});

// How long until another code is allowed: a minute after the last one, and three in any hour.
function waitSeconds(sent: number[], now: number): number {
  const afterLast = (sent.at(-1) ?? 0) + minute;
  const afterThree = (sent.at(-codesPerHour) ?? 0) + hour;
  return Math.max(0, Math.ceil((Math.max(afterLast, afterThree) - now) / 1000));
}

export class CodeLimit {
  constructor(
    private readonly database: DataSource,
    private readonly secret: string,
  ) {}

  // Counts one code for this email if it is allowed. The answer is the same whether or not the
  // email has an account.
  async take(email: string): Promise<{ allowed: boolean; waitSeconds: number }> {
    const id = this.idOf(email);
    await this.database.getRepository(codeLimitRows).delete({ expiresAt: LessThan(new Date()) });

    return this.database.transaction(async (manager) => {
      const rows = manager.getRepository(codeLimitRows);
      // Creating or touching the row also locks it, so requests for one email wait their turn.
      await rows
        .createQueryBuilder()
        .insert()
        .values({ id, expiresAt: new Date(Date.now() + hour) })
        .orUpdate(['id'], ['id'])
        .execute();
      const row = await rows.findOneByOrFail({ id });

      const now = Date.now();
      const sent = row.sentAt.map((date) => date.getTime()).filter((time) => time > now - hour);
      const wait = waitSeconds(sent, now);
      if (wait > 0) return { allowed: false, waitSeconds: wait };

      sent.push(now);
      await rows.update(id, {
        sentAt: sent.map((time) => new Date(time)),
        expiresAt: new Date(now + hour),
      });
      return { allowed: true, waitSeconds: waitSeconds(sent, now) };
    });
  }

  // Starts the count again. Only for someone who has just proved that the email is theirs.
  // The minute after the last code stays, because the accounts service also insists on it.
  async reset(email: string): Promise<void> {
    const id = this.idOf(email);
    await this.database.transaction(async (manager) => {
      const rows = manager.getRepository(codeLimitRows);
      const row = await rows.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      const last = row?.sentAt.at(-1);
      if (!last) return;
      await rows.update(id, { sentAt: [last], expiresAt: new Date(last.getTime() + minute) });
    });
  }

  // The same email always gives the same id, but the id doesn't reveal the email.
  private idOf(email: string): string {
    return createHmac('sha256', this.secret).update(email).digest('hex');
  }
}
