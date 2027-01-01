import {
  Body,
  Controller,
  createParamDecorator,
  type ExecutionContext,
  Get,
  Header,
  Param,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Consultation, OpenConsultation } from '@second-opinion/contracts/consultations';
import {
  type ConsultationRequest,
  consultationRequestSchema,
  requestKeyHeader,
  requestKeySchema,
} from '@second-opinion/contracts/consultations/request';
import type { Request } from 'express';
import { z } from 'zod';
import { PersonId } from '../auth/signed-in.guard.js';
import { Consultations } from './consultations.js';

const RequestKey = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const key = context.switchToHttp().getRequest<Request>().header(requestKeyHeader);
  const { success, data } = requestKeySchema.safeParse(key);
  if (!success) throw new UnprocessableEntityException();
  return data;
});

// A shopper's own requests. Private, so the browser must not keep a copy.
@Controller('consultations')
export class ConsultationsController {
  constructor(private readonly consultations: Consultations) {}

  @Post()
  create(
    @PersonId() shopperId: string,
    @RequestKey() key: string,
    @Body({ schema: consultationRequestSchema }) request: ConsultationRequest,
  ): Promise<Consultation> {
    return this.consultations.create(shopperId, key, request);
  }

  // Must stay above ":id", or "open" would be read as an id.
  @Get('open')
  @Header('Cache-Control', 'no-store')
  async readOpen(@PersonId() shopperId: string): Promise<OpenConsultation> {
    return { consultation: await this.consultations.readOpen(shopperId) };
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  read(
    @PersonId() shopperId: string,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<Consultation> {
    return this.consultations.read(shopperId, id);
  }
}
