import { Body, Controller, Get, Header, Patch } from '@nestjs/common';
import {
  type Profile,
  type ProfileChange,
  profileChangeSchema,
} from '@second-opinion/contracts/auth';
import { Profiles } from './profiles.js';
import { PersonId } from './signed-in.guard.js';

// The signed-in person's own profile. There is no way to ask for someone else's.
@Controller('me')
export class MeController {
  constructor(private readonly profiles: Profiles) {}

  // Private, so the browser must not keep a copy.
  @Get()
  @Header('Cache-Control', 'no-store')
  read(@PersonId() id: string): Promise<Profile> {
    return this.profiles.read(id);
  }

  @Patch()
  change(
    @PersonId() id: string,
    @Body({ schema: profileChangeSchema }) change: ProfileChange,
  ): Promise<Profile> {
    return this.profiles.change(id, change);
  }
}
