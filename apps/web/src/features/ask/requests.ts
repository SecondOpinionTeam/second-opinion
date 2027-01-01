import {
  type Consultation,
  consultationSchema,
  openConsultationSchema,
} from '@second-opinion/contracts/consultations';
import {
  type ConsultationRequest,
  requestKeyHeader,
} from '@second-opinion/contracts/consultations/request';
import { callPrivate } from '../auth/accounts';

const open: Consultation['status'][] = ['SEARCHING', 'CONNECTING', 'LIVE'];
export const isOpen = ({ status }: Consultation) => open.includes(status);

// Sending again with the same key never makes a second request.
export function sendRequest(request: ConsultationRequest, key: string): Promise<Consultation> {
  return callPrivate('/v1/consultations', consultationSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [requestKeyHeader]: key },
    body: JSON.stringify(request),
  });
}

export function readRequest(id: string): Promise<Consultation> {
  return callPrivate(`/v1/consultations/${id}`, consultationSchema);
}

export async function readOpenRequest(signal?: AbortSignal): Promise<Consultation | null> {
  const reply = await callPrivate('/v1/consultations/open', openConsultationSchema, { signal });
  return reply.consultation;
}
