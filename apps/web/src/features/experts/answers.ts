import {
  type Application,
  type ApplicationDraft,
  applicationDraftSchema,
  applicationSchema,
  type Experience,
  type Hour,
  phoneSchema,
  shopDetailsSchema,
  skillsSchema,
} from '@second-opinion/contracts/experts';
import { textProblem } from '../../lib/text-problem';

export const experienceNames: Record<Experience, string> = {
  UNDER_1: 'Under 1',
  FROM_1_TO_3: '1 to 3',
  FROM_4: '4 or more',
};

export const hourNames: Record<Hour, string> = {
  MORNINGS: 'Mornings',
  AFTERNOONS: 'Afternoons',
  EVENINGS: 'Evenings',
};

// The form as it was typed.
export type Answers = {
  experience: Experience | null;
  skills: string;
  shop: 'NO' | 'YES' | null;
  shopDetails: string;
  hours: Hour[];
  phone: string;
};

// The way people write it here: 0300 1234567.
export const phoneText = (phone: string) => `0${phone.slice(3, 6)} ${phone.slice(6)}`;

export function answersFrom(draft: ApplicationDraft): Answers {
  const { earnsFromShop } = draft;
  return {
    experience: draft.experience,
    skills: draft.skills ?? '',
    shop: earnsFromShop === null ? null : earnsFromShop ? 'YES' : 'NO',
    shopDetails: draft.shopDetails ?? '',
    hours: draft.hours,
    phone: draft.phone ? phoneText(draft.phone) : '',
  };
}

function phoneProblem(phone: string, whenEmpty?: string): string | undefined {
  if (!phone.trim()) return whenEmpty;
  return phoneSchema.safeParse(phone).success
    ? undefined
    : 'Type a mobile number, such as 0300 1234567.';
}

// What stops a draft from being saved. Empty answers are fine.
export function draftProblems({ skills, shop, shopDetails, phone }: Answers) {
  return {
    skills: textProblem(skillsSchema, skills),
    shopDetails: shop === 'YES' ? textProblem(shopDetailsSchema, shopDetails) : undefined,
    phone: phoneProblem(phone),
  };
}

// What stops an application from being sent. The backend checks everything again.
export function problemsIn({ experience, skills, shop, shopDetails, hours, phone }: Answers) {
  return {
    experience: experience ? undefined : 'Choose one.',
    skills: textProblem(skillsSchema, skills, 'Tell us what you can help with.'),
    shop: shop ? undefined : 'Choose one.',
    shopDetails:
      shop === 'YES'
        ? textProblem(shopDetailsSchema, shopDetails, 'Tell us which shop, and what you do there.')
        : undefined,
    hours: hours.length ? undefined : 'Choose at least one.',
    phone: phoneProblem(phone, 'Type your WhatsApp number.'),
  };
}

// Only for answers without problems.
export function draftFrom({
  skills,
  shop,
  shopDetails,
  phone,
  ...rest
}: Answers): ApplicationDraft {
  return applicationDraftSchema.parse({
    ...rest,
    skills: skills.trim() || null,
    earnsFromShop: shop && shop === 'YES',
    shopDetails: (shop === 'YES' && shopDetails.trim()) || null,
    phone: phone.trim() || null,
  });
}

export function applicationFrom(answers: Answers): Application {
  return applicationSchema.parse({ ...draftFrom(answers), acceptsTerms: true });
}
