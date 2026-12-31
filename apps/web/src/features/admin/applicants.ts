import type { ExpertStatus } from '@second-opinion/contracts/auth';
import {
  type Applicant,
  type ApplicantSummary,
  applicantListSchema,
  applicantSchema,
  type DecisionRequest,
} from '@second-opinion/contracts/experts/admin';
import { callPrivate } from '../auth/accounts';

const path = '/v1/admin/applications';

export const statusNames: Record<ExpertStatus, string> = {
  WAITING: 'Waiting',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
};

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export function dayText(iso: string): string {
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString() ? 'today' : day.format(date);
}

export const timeText = (iso: string) => `${dayText(iso)}, ${clock.format(new Date(iso))}`;

export async function readApplicants(): Promise<ApplicantSummary[]> {
  return (await callPrivate(path, applicantListSchema)).applicants;
}

export function readApplicant(id: string): Promise<Applicant> {
  return callPrivate(`${path}/${id}`, applicantSchema);
}

export function sendDecision(id: string, decision: DecisionRequest): Promise<Applicant> {
  return callPrivate(`${path}/${id}/decision`, applicantSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(decision),
  });
}
