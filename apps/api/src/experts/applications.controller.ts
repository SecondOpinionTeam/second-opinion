import { Body, Controller, Get, Header, Post, Put } from '@nestjs/common';
import {
  type Application,
  type ApplicationDraft,
  applicationDraftSchema,
  applicationSchema,
  type MyApplication,
} from '@second-opinion/contracts/experts';
import { PersonId } from '../auth/signed-in.guard.js';
import { Applications } from './applications.js';

// The signed-in person's own application to become an expert.
@Controller('me/application')
export class ApplicationsController {
  constructor(private readonly applications: Applications) {}

  // Private, so the browser must not keep a copy.
  @Get()
  @Header('Cache-Control', 'no-store')
  read(@PersonId() personId: string): Promise<MyApplication> {
    return this.applications.read(personId);
  }

  @Put()
  saveDraft(
    @PersonId() personId: string,
    @Body({ schema: applicationDraftSchema }) draft: ApplicationDraft,
  ): Promise<MyApplication> {
    return this.applications.saveDraft(personId, draft);
  }

  @Post()
  send(
    @PersonId() personId: string,
    @Body({ schema: applicationSchema }) application: Application,
  ): Promise<MyApplication> {
    return this.applications.send(personId, application);
  }
}
