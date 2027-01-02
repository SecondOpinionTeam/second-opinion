import type { ConsultationRequest } from '@second-opinion/contracts/consultations/request';

const storageKey = 'second-opinion-question';

// The form as it was typed, plus the key of the request while its result is not known yet. "owner"
// is the id of the person who typed it, or null if they were not signed in.
export type Draft = {
  model: string;
  price: string;
  purpose: ConsultationRequest['purpose'] | null;
  otherPurpose: string;
  question: string;
  requestKey?: string;
  owner: string | null;
};

// This tab keeps the draft while the person signs in or loads the page again. A draft typed before
// signing in goes to the first person who signs in. Nobody else ever gets someone's draft.
export function readDraft(owner: string | null): Draft {
  const empty = { model: '', price: '', purpose: null, otherPurpose: '', question: '', owner };
  try {
    const saved: Draft | null = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if (!saved) return empty;
    if (saved.owner === owner) return saved;
    if (saved.owner === null) {
      const adopted = { ...saved, owner };
      saveDraft(adopted);
      return adopted;
    }
  } catch {
    // It can't be read, so start again.
  }
  forgetDraft();
  return empty;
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
