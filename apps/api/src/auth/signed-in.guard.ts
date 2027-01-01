import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Accounts, type Person } from './accounts.js';

type SignedInRequest = Request & { person?: Person };

const PUBLIC = 'public';

// Opens a route to people who are not signed in. Every other route is private.
export const Public = () => SetMetadata(PUBLIC, true);

export function personOf(context: ExecutionContext): Person {
  const { person } = context.switchToHttp().getRequest<SignedInRequest>();
  if (!person) throw new Error('Only private routes know who is signed in');
  return person;
}

// These give a private route the signed-in person's id or email. Never take either from the
// request itself.
export const PersonId = createParamDecorator((_: unknown, context) => personOf(context).id);
export const PersonEmail = createParamDecorator((_: unknown, context) => personOf(context).email);

@Injectable()
export class SignedInGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accounts: Accounts,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, route)) return true;

    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const token = /^Bearer ([\w.-]+)$/.exec(request.headers.authorization ?? '')?.[1];
    const person = token ? await this.accounts.personOf(token) : null;
    if (!person) throw new UnauthorizedException();
    request.person = person;
    return true;
  }
}
