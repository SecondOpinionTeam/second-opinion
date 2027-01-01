import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type ExpertStatus, expertStatusSchema } from '@second-opinion/contracts/auth';
import {
  type Applicant,
  type ApplicantSummary,
  applicantSchema,
  type DecisionRequest,
} from '@second-opinion/contracts/experts/admin';
import { DataSource, type EntityManager, EntitySchema, In } from '@second-opinion/database';
import { accountRows, profileRows } from '../auth/profiles.js';
import { answersOf, applicationRows } from './applications.js';

type DecisionRow = {
  id: string;
  expertId: string;
  adminId: string;
  from: ExpertStatus;
  to: ExpertStatus;
  reason: string | null;
  createdAt: Date;
};

// How a row of app.expert_decisions looks in our code. Migrations create the table, not this.
export const decisionRows = new EntitySchema<DecisionRow>({
  name: 'expert_decisions',
  columns: {
    id: { type: 'uuid', primary: true, generated: 'uuid' },
    expertId: { name: 'expert_id', type: 'uuid' },
    adminId: { name: 'admin_id', type: 'uuid' },
    from: { name: 'status_before', type: 'text' },
    to: { name: 'status_after', type: 'text' },
    reason: { type: 'text', nullable: true },
    // Set by the database.
    createdAt: { name: 'created_at', type: 'timestamptz', insert: false },
  },
});

const timeOf = (date: Date | null | undefined) => date?.toISOString() ?? null;

// What admins do with applications. The routes that use this are only for admins.
@Injectable()
export class Decisions {
  constructor(private readonly database: DataSource) {}

  // Those who wait the longest come first, then the ones decided last. Everyone is in one list,
  // because the pilot has only a few dozen experts.
  async list(): Promise<ApplicantSummary[]> {
    const { manager } = this.database;
    const people = await manager
      .getRepository(profileRows)
      .findBy({ expertStatus: In(expertStatusSchema.options) });
    const ids = people.map(({ id }) => id);
    const [applications, decisions] = await Promise.all([
      manager.getRepository(applicationRows).findBy({ personId: In(ids) }),
      this.decisionsOn(manager, ids),
    ]);
    const applicants = people.map(({ id, name, expertStatus }) => {
      const last = decisions.find(({ expertId }) => expertId === id);
      return {
        personId: id,
        name: name ?? 'No name',
        status: expertStatusSchema.parse(expertStatus),
        sentAt: timeOf(applications.find(({ personId }) => personId === id)?.sentAt),
        lastDecision: last ? { by: last.by, at: last.at } : null,
      };
    });
    const waiting = applicants.filter(({ status }) => status === 'WAITING');
    const decided = applicants.filter(({ status }) => status !== 'WAITING');
    waiting.sort((a, b) => (a.sentAt ?? '').localeCompare(b.sentAt ?? ''));
    decided.sort((a, b) => (b.lastDecision?.at ?? '').localeCompare(a.lastDecision?.at ?? ''));
    return [...waiting, ...decided];
  }

  read(adminId: string, expertId: string): Promise<Applicant> {
    return this.applicant(this.database.manager, adminId, expertId);
  }

  // Saves the decision, its record and the feedback together, or nothing.
  decide(
    adminId: string,
    expertId: string,
    { from, to, sentAt, lastDecisionId, reason }: DecisionRequest,
  ): Promise<Applicant> {
    if (adminId === expertId) throw new ForbiddenException({ code: 'OWN_APPLICATION' });
    return this.database.transaction(async (manager) => {
      const people = manager.getRepository(profileRows);
      // Locked, so a second admin waits here and then sees that it is already decided.
      const expert = await people.findOne({
        where: { id: expertId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!expert?.expertStatus) throw new NotFoundException();
      const applications = manager.getRepository(applicationRows);
      const application = await applications.findOneBy({ personId: expertId });
      const [last] = await this.decisionsOn(manager, [expertId]);
      if (
        expert.expertStatus !== from ||
        timeOf(application?.sentAt) !== sentAt ||
        (last?.id ?? null) !== lastDecisionId
      ) {
        throw new ConflictException({ code: 'ALREADY_DECIDED' });
      }
      await people.update(expertId, { expertStatus: to });
      await manager.getRepository(decisionRows).insert({ expertId, adminId, from, to, reason });
      if (to === 'REJECTED') await applications.update(expertId, { feedback: reason });
      return this.applicant(manager, adminId, expertId);
    });
  }

  private async applicant(
    manager: EntityManager,
    adminId: string,
    expertId: string,
  ): Promise<Applicant> {
    const person = await manager.getRepository(profileRows).findOneBy({ id: expertId });
    if (!person?.expertStatus) throw new NotFoundException();
    const row = await manager.getRepository(applicationRows).findOneBy({ personId: expertId });
    const account = await manager.getRepository(accountRows).findOneBy({ id: expertId });
    const decisions = await this.decisionsOn(manager, [expertId]);
    return applicantSchema.parse({
      personId: expertId,
      name: person.name ?? 'No name',
      status: person.expertStatus,
      sentAt: timeOf(row?.sentAt),
      isOwn: adminId === expertId,
      email: account?.email ?? null,
      // What someone is still writing is not for admins yet.
      answers: row?.sentAt ? answersOf(row) : null,
      decisions: decisions.map(({ expertId: _, ...decision }) => decision),
    });
  }

  // The newest first, with the name of the admin.
  private async decisionsOn(manager: EntityManager, expertIds: string[]) {
    const rows = await manager.getRepository(decisionRows).find({
      where: { expertId: In(expertIds) },
      order: { createdAt: 'DESC' },
    });
    const admins = await manager
      .getRepository(profileRows)
      .findBy({ id: In(rows.map(({ adminId }) => adminId)) });
    return rows.map(({ adminId, createdAt, ...row }) => ({
      ...row,
      by: admins.find(({ id }) => id === adminId)?.name ?? 'No name',
      at: createdAt.toISOString(),
    }));
  }
}
