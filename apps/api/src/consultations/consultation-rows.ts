import {
  type Consultation,
  consultationSchema,
  type PilotPricing,
} from '@second-opinion/contracts/consultations';
import type { ConsultationRequest } from '@second-opinion/contracts/consultations/request';
import { EntitySchema } from '@second-opinion/database';

export type ConsultationRow = {
  id: string;
  shopperId: string;
  expertId: string | null;
  requestKey: string;
  model: string;
  offeredMinor: number | null;
  purpose: ConsultationRequest['purpose'];
  otherPurpose: string | null;
  question: string;
  pricing: PilotPricing;
  status: Consultation['status'];
  reason: string | null;
  revision: number;
  connectBy: Date;
  startedAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

// How a row of app.consultations looks in our code. Migrations create the table, not this.
export const consultationRows = new EntitySchema<ConsultationRow>({
  name: 'consultations',
  columns: {
    id: { type: 'uuid', primary: true, generated: 'uuid' },
    shopperId: { name: 'shopper_id', type: 'uuid' },
    expertId: { name: 'expert_id', type: 'uuid', nullable: true },
    requestKey: { name: 'request_key', type: 'uuid' },
    model: { type: 'text' },
    offeredMinor: { name: 'offered_minor', type: 'integer', nullable: true },
    purpose: { type: 'text' },
    otherPurpose: { name: 'other_purpose', type: 'text', nullable: true },
    question: { type: 'text' },
    pricing: { type: 'jsonb' },
    status: { type: 'text' },
    reason: { type: 'text', nullable: true },
    revision: { type: 'integer' },
    connectBy: { name: 'connect_by', type: 'timestamptz' },
    startedAt: { name: 'started_at', type: 'timestamptz', nullable: true },
    endsAt: { name: 'ends_at', type: 'timestamptz', nullable: true },
    createdAt: { name: 'created_at', type: 'timestamptz' },
    updatedAt: { name: 'updated_at', type: 'timestamptz', updateDate: true },
  },
});

// What the shopper may see. The shared rules check it, so nothing private can slip in.
export function snapshotOf(row: ConsultationRow): Consultation {
  return consultationSchema.parse({
    id: row.id,
    revision: row.revision,
    category: 'LAPTOP',
    status: row.status,
    ...(row.reason && { reason: row.reason }),
    pricing: row.pricing,
    createdAt: row.createdAt.toISOString(),
    connectBy: row.connectBy.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
  });
}
