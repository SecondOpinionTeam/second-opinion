import type { ConsultationRequest } from '@second-opinion/contracts/consultations/request';

const storageKey = 'second-opinion-question';

// The form as it was typed, plus the key of the request while its result is not known yet.
export type Draft = {
  model: string;
  price: string;
  purpose: ConsultationRequest['purpose'] | null;
  otherPurpose: string;
  question: string;
  requestKey?: string;
};

const emptyDraft: Draft = { model: '', price: '', purpose: null, otherPurpose: '', question: '' };

// This tab keeps the draft while the person signs in or loads the page again.
export function readDraft(): Draft {
  try {
    return { ...emptyDraft, ...JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') };
  } catch {
    return emptyDraft;
  }
}

export function saveDraft(draft: Draft) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    // The browser doesn't allow it. Asking still works without.
  }
}

export function forgetDraft() {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Nothing was kept.
  }
}
