import {
  type Application,
  type ApplicationDraft,
  applicationDraftSchema,
  applicationSchema,
  type Experience,
  type Hour,
  shopDetailsSchema,
  skillsSchema,
} from '@second-opinion/contracts/experts';
import { textProblem } from '../../lib/text-problem';

// The form as it was typed.
export type Answers = {
  experience: Experience | null;
  skills: string;
  shop: 'NO' | 'YES' | null;
  shopDetails: string;
  hours: Hour[];
};

export function answersFrom(draft: ApplicationDraft): Answers {
  const { earnsFromShop } = draft;
  return {
    experience: draft.experience,
    skills: draft.skills ?? '',
    shop: earnsFromShop === null ? null : earnsFromShop ? 'YES' : 'NO',
    shopDetails: draft.shopDetails ?? '',
    hours: draft.hours,
  };
}

// What stops a draft from being saved. Empty answers are fine.
export function draftProblems({ skills, shop, shopDetails }: Answers) {
  return {
    skills: textProblem(skillsSchema, skills),
    shopDetails: shop === 'YES' ? textProblem(shopDetailsSchema, shopDetails) : undefined,
  };
}

// What stops an application from being sent. The backend checks everything again.
export function problemsIn({ experience, skills, shop, shopDetails, hours }: Answers) {
  return {
    experience: experience ? undefined : 'Choose one.',
    skills: textProblem(skillsSchema, skills, 'Tell us what you can help with.'),
    shop: shop ? undefined : 'Choose one.',
    shopDetails:
      shop === 'YES'
        ? textProblem(shopDetailsSchema, shopDetails, 'Tell us which shop, and what you do there.')
        : undefined,
    hours: hours.length ? undefined : 'Choose at least one.',
  };
}

// Only for answers without problems.
export function draftFrom({ skills, shop, shopDetails, ...rest }: Answers): ApplicationDraft {
  return applicationDraftSchema.parse({
    ...rest,
    skills: skills.trim() || null,
    earnsFromShop: shop && shop === 'YES',
    shopDetails: (shop === 'YES' && shopDetails.trim()) || null,
  });
}

export function applicationFrom(answers: Answers): Application {
  return applicationSchema.parse({ ...draftFrom(answers), acceptsTerms: true });
}
