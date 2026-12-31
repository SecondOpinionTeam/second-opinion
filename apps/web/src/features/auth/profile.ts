import { nameSchema, type ProfileChange, profileSchema } from '@second-opinion/contracts/auth';
import { callPrivate } from './accounts';

export function readProfile() {
  return callPrivate('/v1/me', profileSchema);
}

export function changeProfile(change: ProfileChange) {
  return callPrivate('/v1/me', profileSchema, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  });
}

export function nameError(name: string): string | undefined {
  if (nameSchema.safeParse(name).success) return;
  return name.trim() ? 'Use 3 to 60 letters.' : 'Type your name.';
}
