import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { ExpertStatus } from '@second-opinion/contracts/auth';
import {
  type Application,
  type ApplicationDraft,
  type MyApplication,
  myApplicationSchema,
} from '@second-opinion/contracts/experts';
import { DataSource, type EntityManager, EntitySchema } from '@second-opinion/database';
import { profileRows } from '../auth/profiles.js';

type ApplicationRow = ApplicationDraft & {
  personId: string;
  termsAcceptedAt: Date | null;
  sentAt: Date | null;
  feedback: string | null;
  updatedAt: Date;
};

// How a row of app.expert_applications looks in our code. Migrations create the table, not this.
export const applicationRows = new EntitySchema<ApplicationRow>({
  name: 'expert_applications',
  columns: {
    personId: { name: 'person_id', type: 'uuid', primary: true },
    experience: { type: 'text', nullable: true },
    skills: { type: 'text', nullable: true },
    earnsFromShop: { name: 'earns_from_shop', type: 'boolean', nullable: true },
    shopDetails: { name: 'shop_details', type: 'text', nullable: true },
    hours: { type: 'text', array: true },
    phone: { type: 'text', nullable: true },
    termsAcceptedAt: { name: 'terms_accepted_at', type: 'timestamptz', nullable: true },
    sentAt: { name: 'sent_at', type: 'timestamptz', nullable: true },
    feedback: { type: 'text', nullable: true },
    updatedAt: { name: 'updated_at', type: 'timestamptz', updateDate: true },
  },
});

export const answersOf = (row: ApplicationRow): ApplicationDraft => ({
  experience: row.experience,
  skills: row.skills,
  earnsFromShop: row.earnsFromShop,
  shopDetails: row.shopDetails,
  hours: row.hours,
  phone: row.phone,
});

const noAnswers: ApplicationDraft = {
  experience: null,
  skills: null,
  earnsFromShop: null,
  shopDetails: null,
  hours: [],
  phone: null,
};

function applicationOf(status: ExpertStatus | null, row: ApplicationRow | null): MyApplication {
  return myApplicationSchema.parse({
    status,
    feedback: status === 'REJECTED' ? (row?.feedback ?? null) : null,
    sentAt: row?.sentAt?.toISOString() ?? null,
    answers: row ? answersOf(row) : noAnswers,
  });
}

// Every method works on the person's own application. There is no way to name someone else's.
@Injectable()
export class Applications {
  constructor(private readonly database: DataSource) {}

  async read(personId: string): Promise<MyApplication> {
    const { manager } = this.database;
    const { expertStatus } = await this.findPerson(manager, personId);
    const row = await manager.getRepository(applicationRows).findOneBy({ personId });
    return applicationOf(expertStatus, row);
  }

  saveDraft(personId: string, draft: ApplicationDraft): Promise<MyApplication> {
    // The changed answers were not sent, and the terms are accepted each time someone sends.
    return this.change(personId, { ...draft, sentAt: null, termsAcceptedAt: null });
  }

  send(personId: string, { acceptsTerms: _, ...answers }: Application): Promise<MyApplication> {
    const now = new Date();
    return this.change(personId, { ...answers, sentAt: now, termsAcceptedAt: now }, 'WAITING');
  }

  // Saves the application and the new status together, or neither.
  private change(
    personId: string,
    changes: Omit<ApplicationRow, 'personId' | 'feedback' | 'updatedAt'>,
    newStatus?: ExpertStatus,
  ): Promise<MyApplication> {
    return this.database.transaction(async (manager) => {
      // Locked, so an admin can't decide on it while it changes.
      const { expertStatus } = await this.findPerson(manager, personId, true);
      if (expertStatus !== null && expertStatus !== 'REJECTED') {
        throw new ConflictException({ code: 'APPLICATION_LOCKED' });
      }
      const rows = manager.getRepository(applicationRows);
      await rows.save({ personId, ...changes });
      if (newStatus) {
        await manager.getRepository(profileRows).update(personId, { expertStatus: newStatus });
      }
      const row = await rows.findOneByOrFail({ personId });
      return applicationOf(newStatus ?? expertStatus, row);
    });
  }

  private async findPerson(manager: EntityManager, id: string, lock = false) {
    const person = await manager.getRepository(profileRows).findOne({
      where: { id },
      ...(lock && { lock: { mode: 'pessimistic_write' } }),
    });
    if (!person?.termsAcceptedAt) throw new ForbiddenException({ code: 'PROFILE_INCOMPLETE' });
    return person;
  }
}
