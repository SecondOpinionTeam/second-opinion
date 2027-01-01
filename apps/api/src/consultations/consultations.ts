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
import { Jobs } from '../jobs/jobs.js';
import { type ConsultationRow, consultationRows, snapshotOf } from './consultation-rows.js';

const open: Consultation['status'][] = ['SEARCHING', 'CONNECTING', 'LIVE'];

@Injectable()
export class Consultations {
  constructor(
    private readonly database: DataSource,
    private readonly jobs: Jobs,
  ) {}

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
      await this.closeOverdue(manager, { shopperId });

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
      const row = await rows.findOneByOrFail({ id });
      // The database's times are more exact than ours, so this makes sure the job is never early.
      const afterDeadline = new Date(row.connectBy.getTime() + 1);
      await this.jobs.add(manager, 'EXPIRE_REQUEST', id, afterDeadline);
      return snapshotOf(row);
    });
  }

  // Someone else's request looks the same as one that doesn't exist.
  async read(shopperId: string, id: string): Promise<Consultation> {
    await this.closeOverdue(this.database.manager, { shopperId });
    const row = await this.database.getRepository(consultationRows).findOneBy({ id, shopperId });
    if (!row) throw new NotFoundException();
    return snapshotOf(row);
  }

  async readOpen(shopperId: string): Promise<Consultation | null> {
    await this.closeOverdue(this.database.manager, { shopperId });
    const row = await this.database
      .getRepository(consultationRows)
      .findOneBy({ shopperId, status: In(open) });
    return row && snapshotOf(row);
  }

  // For the job that is due when the two minutes are over.
  async expire(manager: EntityManager, id: string): Promise<void> {
    await this.closeOverdue(manager, { id });
  }

  // Closes requests whose two minutes ended before a call started. It never touches a live call.
  // Reading or asking again also does this, so nobody has to wait for the job.
  private async closeOverdue(
    manager: EntityManager,
    whose: { id: string } | { shopperId: string },
  ): Promise<void> {
    await manager
      .getRepository(consultationRows)
      .createQueryBuilder()
      .update()
      .set({
        status: 'EXPIRED',
        reason: () => `CASE status WHEN 'SEARCHING' THEN 'MATCH_TIMEOUT' ELSE 'JOIN_TIMEOUT' END`,
        revision: () => 'revision + 1',
      })
      .where({ ...whose, status: In(['SEARCHING', 'CONNECTING']) })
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
