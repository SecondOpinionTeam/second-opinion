import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Consultation, pilotOffer } from '@second-opinion/contracts/consultations';
import type { ConsultationRequest } from '@second-opinion/contracts/consultations/request';
import { DataSource, type EntityManager, In } from '@second-opinion/database';
import { profileRows } from '../auth/profiles.js';
import { type ConsultationRow, consultationRows, snapshotOf } from './consultation-rows.js';

const open: Consultation['status'][] = ['SEARCHING', 'CONNECTING', 'LIVE'];

@Injectable()
export class Consultations {
  constructor(private readonly database: DataSource) {}

  // Creates one request. Sending the same one again with the same key returns the first one.
  async create(
    shopperId: string,
    requestKey: string,
    request: ConsultationRequest,
  ): Promise<Consultation> {
    return this.database.transaction(async (manager) => {
      // Locks the shopper's profile, so their requests wait their turn, even from two phones.
      const shopper = await manager.getRepository(profileRows).findOne({
        where: { id: shopperId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!shopper?.termsAcceptedAt) {
        throw new ForbiddenException({ code: 'PROFILE_INCOMPLETE' });
      }
      await this.closeOverdue(manager, shopperId);

      const rows = manager.getRepository(consultationRows);
      const details = {
        model: request.model,
        offeredMinor: request.offeredMinor ?? null,
        purpose: request.purpose,
        otherPurpose: request.otherPurpose ?? null,
        question: request.question,
      };
      const earlier = await rows.findOneBy({ shopperId, requestKey });
      if (earlier) {
        if (!isSame(earlier, details)) throw new ConflictException({ code: 'KEY_REUSED' });
        return snapshotOf(earlier);
      }
      if (await rows.existsBy({ shopperId, status: In(open) })) {
        throw new ConflictException({ code: 'REQUEST_ALREADY_OPEN' });
      }

      // The database adds the id, the times and the deadline.
      const { id } = await rows
        .insert({ shopperId, requestKey, ...details, pricing: pilotOffer })
        .then(({ identifiers }) => identifiers[0]);
      return snapshotOf(await rows.findOneByOrFail({ id }));
    });
  }

  // Someone else's request looks the same as one that doesn't exist.
  async read(shopperId: string, id: string): Promise<Consultation> {
    await this.closeOverdue(this.database.manager, shopperId);
    const row = await this.database.getRepository(consultationRows).findOneBy({ id, shopperId });
    if (!row) throw new NotFoundException();
    return snapshotOf(row);
  }

  async readOpen(shopperId: string): Promise<Consultation | null> {
    await this.closeOverdue(this.database.manager, shopperId);
    const row = await this.database
      .getRepository(consultationRows)
      .findOneBy({ shopperId, status: In(open) });
    return row && snapshotOf(row);
  }

  // Closes this shopper's request if nobody accepted it in time. A job will do this for everyone
  // (#14). Until then, an old request must not stop the shopper from asking again.
  private async closeOverdue(manager: EntityManager, shopperId: string): Promise<void> {
    await manager
      .getRepository(consultationRows)
      .createQueryBuilder()
      .update()
      .set({ status: 'EXPIRED', reason: 'MATCH_TIMEOUT', revision: () => 'revision + 1' })
      .where({ shopperId, status: 'SEARCHING' })
      .andWhere('connect_by <= now()')
      .execute();
  }
}

type Details = Pick<
  ConsultationRow,
  'model' | 'offeredMinor' | 'purpose' | 'otherPurpose' | 'question'
>;

function isSame(row: ConsultationRow, details: Details): boolean {
  const names = Object.keys(details) as (keyof Details)[];
  return names.every((name) => row[name] === details[name]);
}
