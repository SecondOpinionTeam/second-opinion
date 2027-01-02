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

const recent = (row: CodeLimitRow, now: number) =>
  row.sentAt.map((date) => date.getTime()).filter((time) => time > now - hour);

export class CodeLimit {
  constructor(
    private readonly database: DataSource,
    private readonly secret: string,
  ) {}

  // Counts one code for this email and says when, or returns null if it isn't allowed now. The
  // answer is the same whether or not the email has an account.
  async take(email: string): Promise<Date | null> {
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
      const sent = recent(row, now);
      if (waitSeconds(sent, now) > 0) return null;

      sent.push(now);
      await rows.update(id, {
        sentAt: sent.map((time) => new Date(time)),
        expiresAt: new Date(now + hour),
      });
      return new Date(now);
    });
  }

  // For a code that was counted but definitely never sent.
  async giveBack(email: string, countedAt: Date): Promise<void> {
    await this.change(email, ({ sentAt }) => ({
      sentAt: sentAt.filter((time) => time.getTime() !== countedAt.getTime()),
    }));
  }

  // How long until this email may have another code. Counts nothing.
  async waitFor(email: string): Promise<number> {
    const row = await this.database
      .getRepository(codeLimitRows)
      .findOneBy({ id: this.idOf(email) });
    const now = Date.now();
    return row ? waitSeconds(recent(row, now), now) : 0;
  }

  // Starts the count again. Only for someone who has just proved that the email is theirs.
  // The minute after the last code stays, because the accounts service also insists on it.
  async reset(email: string): Promise<void> {
    await this.change(email, ({ sentAt }) => {
      const last = sentAt.at(-1);
      return last ? { sentAt: [last], expiresAt: new Date(last.getTime() + minute) } : { sentAt };
    });
  }

  private async change(
    email: string,
    next: (row: CodeLimitRow) => Partial<CodeLimitRow>,
  ): Promise<void> {
    const id = this.idOf(email);
    await this.database.transaction(async (manager) => {
      const rows = manager.getRepository(codeLimitRows);
      const row = await rows.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (row) await rows.update(id, next(row));
    });
  }

  // The same email always gives the same id, but the id doesn't reveal the email.
  private idOf(email: string): string {
    return createHmac('sha256', this.secret).update(email).digest('hex');
  }
}
