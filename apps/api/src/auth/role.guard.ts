import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Profile } from '@second-opinion/contracts/auth';
import { Profiles } from './profiles.js';
import { personOf } from './signed-in.guard.js';

const rules = {
  ADMIN: (person: Profile) => person.isAdmin,
  APPROVED_EXPERT: (person: Profile) => person.expertStatus === 'APPROVED',
};

const ROLE = 'role';

// Keeps a route, or a whole controller, for one role. Without it, everyone who is signed in may
// use the route.
export const OnlyFor = (role: keyof typeof rules) => SetMetadata(ROLE, role);

// Runs after the sign-in check. Looks the role up on every request, so taking it away works at once.
@Injectable()
export class RoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly profiles: Profiles,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = [context.getHandler(), context.getClass()];
    const role = this.reflector.getAllAndOverride<keyof typeof rules | undefined>(ROLE, route);
    if (!role) return true;
    const profile = await this.profiles.read(personOf(context).id);
    if (!rules[role](profile)) throw new ForbiddenException();
    return true;
  }
}
