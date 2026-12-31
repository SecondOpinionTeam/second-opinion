import { Body, Controller, Get, Header, Param, Post } from '@nestjs/common';
import {
  type Applicant,
  type ApplicantSummary,
  type DecisionRequest,
  decisionRequestSchema,
} from '@second-opinion/contracts/experts/admin';
import { z } from 'zod';
import { OnlyFor } from '../auth/role.guard.js';
import { PersonId } from '../auth/signed-in.guard.js';
import { Decisions } from './decisions.js';

// Private, so the browser must not keep a copy.
@Controller('admin/applications')
@OnlyFor('ADMIN')
export class DecisionsController {
  constructor(private readonly decisions: Decisions) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(): Promise<{ applicants: ApplicantSummary[] }> {
    return { applicants: await this.decisions.list() };
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  read(
    @PersonId() adminId: string,
    @Param('id', { schema: z.uuid() }) expertId: string,
  ): Promise<Applicant> {
    return this.decisions.read(adminId, expertId);
  }

  @Post(':id/decision')
  decide(
    @PersonId() adminId: string,
    @Param('id', { schema: z.uuid() }) expertId: string,
    @Body({ schema: decisionRequestSchema }) request: DecisionRequest,
  ): Promise<Applicant> {
    return this.decisions.decide(adminId, expertId, request);
  }
}
