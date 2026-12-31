import type { Profile } from '@second-opinion/contracts/auth';
import { useSyncExternalStore } from 'react';

// Remembered in this browser, so people land on their own home without seeing another one first.
// It only decides what to show. The backend decides what is allowed.
export const roleKey = 'second-opinion-role';

const homes = { ADMIN: '/admin/applications', EXPERT: '/expert', APPLICANT: '/' } as const;

type Role = keyof typeof homes;

const listeners = new Set<() => void>();

// Null for shoppers and for people who are signed out.
export function readRole(): Role | null {
  if (typeof window === 'undefined') return null;
  try {
    const role = localStorage.getItem(roleKey);
    return role === 'ADMIN' || role === 'EXPERT' || role === 'APPLICANT' ? role : null;
  } catch {
    return null;
  }
}

function roleOf({ isAdmin, expertStatus }: Profile): Role | null {
  if (isAdmin) return 'ADMIN';
  if (expertStatus === 'APPROVED' || expertStatus === 'SUSPENDED') return 'EXPERT';
  return expertStatus && 'APPLICANT';
}

function save(role: Role | null) {
  try {
    if (role) localStorage.setItem(roleKey, role);
    else localStorage.removeItem(roleKey);
  } catch {
    // The browser doesn't allow it. Everyone then starts on the shopper's home.
  }
  for (const listener of listeners) listener();
}

export const rememberRole = (profile: Profile) => save(roleOf(profile));
export const forgetRole = () => save(null);

const homeOf = (role: Role | null) => (role ? homes[role] : '/');
export const myHome = () => homeOf(readRole());

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed it.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useRole(): Role | null {
  return useSyncExternalStore(subscribe, readRole, () => null);
}
