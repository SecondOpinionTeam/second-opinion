import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Profile, ProfileChange } from '@second-opinion/contracts/auth';
import { DataSource, EntitySchema } from '@second-opinion/database';

type ProfileRow = Profile & { termsAcceptedAt: Date | null; updatedAt: Date };

// How a row of app.profiles looks in our code. Migrations create the table, not this.
export const profileRows = new EntitySchema<ProfileRow>({
  name: 'profiles',
  columns: {
    id: { type: 'uuid', primary: true },
    name: { type: 'text', nullable: true },
    isAdmin: { name: 'is_admin', type: 'boolean', default: false },
    expertStatus: { name: 'expert_status', type: 'text', nullable: true },
    termsAcceptedAt: { name: 'terms_accepted_at', type: 'timestamptz', nullable: true },
    // TypeORM sets this by itself on every change.
    updatedAt: { name: 'updated_at', type: 'timestamptz', updateDate: true },
  },
});

// The id and email of every account, from the accounts service. We can only read it, and use it only
// where someone may see the email.
export const accountRows = new EntitySchema<{ id: string; email: string | null }>({
  name: 'accounts',
  columns: {
    id: { type: 'uuid', primary: true },
    email: { type: 'text', nullable: true },
  },
});

const profileOf = ({ id, name, isAdmin, expertStatus }: ProfileRow): Profile => ({
  id,
  name,
  isAdmin,
  expertStatus,
});

@Injectable()
export class Profiles {
  constructor(private readonly database: DataSource) {}

  async read(id: string): Promise<Profile> {
    return profileOf(await this.findOrCreate(id));
  }

  async change(id: string, { name, acceptsTerms }: ProfileChange): Promise<Profile> {
    const row = await this.findOrCreate(id);
    const { termsAcceptedAt } = row;
    if (!termsAcceptedAt && !acceptsTerms) {
      throw new UnprocessableEntityException({ code: 'TERMS_NOT_ACCEPTED' });
    }
    await this.rows.update(id, { name, termsAcceptedAt: termsAcceptedAt ?? new Date() });
    return profileOf({ ...row, name });
  }

  private get rows() {
    return this.database.getRepository(profileRows);
  }

  // Creates the profile on the first sign-in. The database allows only one per person,
  // so two tabs asking at the same moment still end up with the same one.
  private async findOrCreate(id: string): Promise<ProfileRow> {
    await this.rows.createQueryBuilder().insert().values({ id }).orIgnore().execute();
    return this.rows.findOneByOrFail({ id });
  }
}
