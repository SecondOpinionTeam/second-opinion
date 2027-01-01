import {
  type Application,
  type ApplicationDraft,
  type MyApplication,
  myApplicationSchema,
} from '@second-opinion/contracts/experts';
import { callPrivate } from '../auth/accounts';

const path = '/v1/me/application';

export function readApplication(): Promise<MyApplication> {
  return callPrivate(path, myApplicationSchema);
}

function write(method: 'PUT' | 'POST', body: ApplicationDraft | Application) {
  return callPrivate(path, myApplicationSchema, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const saveDraft = (draft: ApplicationDraft) => write('PUT', draft);
export const sendApplication = (application: Application) => write('POST', application);
