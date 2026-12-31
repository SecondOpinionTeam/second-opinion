import {
  type ConsultationRequest,
  consultationRequestSchema,
} from '@second-opinion/contracts/consultations/request';
import type { Draft } from './draft';

const { model, otherPurpose, question } = consultationRequestSchema.shape;
const mostRupees = 10_000_000;

type Schema = { safeParse(value: unknown): { success: boolean } };

function textProblem(schema: Schema, text: string, whenEmpty: string) {
  if (!text.trim()) return whenEmpty;
  return schema.safeParse(text).success ? undefined : 'Remove the unusual characters.';
}

// People write prices in many ways, such as "Rs. 78,000/-".
function rupeesOf(price: string): number | null {
  const digits = price.replace(/rs\.?|\/-|[\s,]/gi, '');
  if (!digits) return null;
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
}

// What is wrong with each field, if anything. The backend checks everything again.
export function problemsIn(draft: Draft) {
  const rupees = rupeesOf(draft.price);
  const priceIsFine = rupees === null || (rupees >= 1 && rupees <= mostRupees);
  const note = draft.purpose === 'OTHER' && draft.otherPurpose.trim();
  return {
    model: textProblem(model, draft.model, 'Type the laptop model.'),
    price: priceIsFine ? undefined : 'Type the price in whole rupees, like 10000.',
    purpose: draft.purpose ? undefined : 'Choose one.',
    otherPurpose: note ? textProblem(otherPurpose, note, '') : undefined,
    question: textProblem(question, draft.question, 'Type your question.'),
  };
}

// Only for a draft without problems.
export function requestFrom(draft: Draft): ConsultationRequest {
  const rupees = rupeesOf(draft.price);
  const note = draft.purpose === 'OTHER' && draft.otherPurpose.trim();
  return consultationRequestSchema.parse({
    model: draft.model,
    ...(rupees !== null && { offeredMinor: rupees * 100 }),
    purpose: draft.purpose,
    ...(note && { otherPurpose: note }),
    question: draft.question,
  });
}
