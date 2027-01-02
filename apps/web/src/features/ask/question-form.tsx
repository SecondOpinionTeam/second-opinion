import type { Consultation } from '@second-opinion/contracts/consultations';
import type { ConsultationRequest } from '@second-opinion/contracts/consultations/request';
import { BackButton } from '@second-opinion/ui/back-button';
import { Choices, ErrorText, Field, TextArea } from '@second-opinion/ui/field';
import { SubmitButton } from '@second-opinion/ui/submit-button';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { BackendError } from '../../lib/backend';
import { accounts } from '../auth/accounts';
import { myHome } from '../auth/role';
import { useForm } from '../auth/use-form';
import { Offer } from '../pricing/offer';
import { problemsIn, requestFrom } from './check-draft';
import { type Draft, readDraft, saveDraft } from './draft';
import { isOpen, readOpenRequest, sendRequest } from './requests';

const purposes: Record<ConsultationRequest['purpose'], string> = {
  STUDY: 'Study',
  WORK: 'Work',
  GAMING: 'Gaming',
  OTHER: 'Something else',
};

export function QuestionForm({
  personId,
  onSent,
}: {
  personId: string | null;
  onSent: (request: Consultation) => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => readDraft(personId));
  const isShown = useRef(false);
  const { form, busy, errors, run, clear } = useForm<
    'model' | 'price' | 'purpose' | 'otherPurpose' | 'question' | 'form'
  >();

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  function keep(next: Draft) {
    // A slow reply must not bring the draft back after the person signed out.
    if (!isShown.current) return;
    setDraft(next);
    saveDraft(next);
  }

  // Different details make a different request, so the old key no longer fits.
  function change<Name extends keyof ReturnType<typeof problemsIn>>(name: Name, to: Draft[Name]) {
    clear(name);
    keep({ ...draft, [name]: to, requestKey: undefined });
  }

  async function send() {
    const signIn = () => router.push('/sign-in?next=ask');
    const { data } = await accounts().getSession();
    if (!data.session) return signIn();

    const sendWith = (requestKey: string) => {
      // Kept until we know the result, so trying again can't make a second request.
      keep({ ...draft, requestKey });
      return sendRequest(requestFrom(draft), requestKey);
    };
    let request: Consultation | null;
    try {
      request = await sendWith(draft.requestKey ?? crypto.randomUUID());
      // The earlier try did arrive, but it is over by now. This one is a new search.
      if (draft.requestKey && !isOpen(request)) request = await sendWith(crypto.randomUUID());
    } catch (error) {
      const code = error instanceof BackendError ? error.code : '';
      // The sign-in ended, or the person left before giving a name.
      if (code === 'UNAUTHENTICATED' || code === 'PROFILE_INCOMPLETE') return signIn();
      // They already asked, perhaps on another device. Show that one.
      request = code === 'REQUEST_ALREADY_OPEN' ? await readOpenRequest() : null;
      if (!request) throw error;
    }
    keep({ ...draft, requestKey: undefined });
    onSent(request);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    run(problemsIn(draft), 'form', send);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-3 pb-7 lg:max-w-270 lg:px-8 lg:pt-12">
      <BackButton onClick={() => router.push(myHome())} />
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        className="mt-2 flex flex-1 animate-appear flex-col lg:flex-none"
      >
        <h1 className="text-title font-semibold">Tell us about the laptop</h1>
        <div className="lg:mt-1 lg:grid lg:grid-cols-2 lg:gap-x-18">
          <div>
            <Field
              label="Laptop model"
              value={draft.model}
              error={errors.model}
              onChange={(event) => change('model', event.target.value)}
              autoComplete="off"
              maxLength={100}
              required
            />
            <Field
              label="Price you were offered, in Rs. (optional)"
              value={draft.price}
              error={errors.price}
              onChange={(event) => change('price', event.target.value)}
              inputMode="numeric"
              autoComplete="off"
              maxLength={20}
            />
            <Choices
              label="What will you use it for?"
              options={purposes}
              value={draft.purpose}
              error={errors.purpose}
              onChoose={(purpose) => change('purpose', purpose)}
              required
            />
            {draft.purpose === 'OTHER' && (
              <div className="animate-appear">
                <Field
                  label="Tell us what for (optional)"
                  value={draft.otherPurpose}
                  error={errors.otherPurpose}
                  onChange={(event) => change('otherPurpose', event.target.value)}
                  autoComplete="off"
                  maxLength={100}
                />
              </div>
            )}
          </div>
          <div>
            <TextArea
              label="Your question"
              value={draft.question}
              error={errors.question}
              onChange={(event) => change('question', event.target.value)}
              maxLength={1000}
              required
              className="h-28 lg:h-35"
            />
            <p className="mt-2 text-small">Leave out the seller’s name and number.</p>
          </div>
        </div>
        <div className="mt-auto pt-6 lg:mt-9 lg:flex lg:items-center lg:gap-12 lg:border-t lg:border-line lg:pt-7">
          <div className="lg:flex-1">
            <p className="text-small">Only the expert who takes your call will see this.</p>
            <ErrorText>{errors.form}</ErrorText>
          </div>
          <div className="mt-3 flex flex-col items-center gap-2 lg:mt-0 lg:w-70">
            <SubmitButton busy={busy}>Find an expert</SubmitButton>
            <Offer />
          </div>
        </div>
      </form>
    </main>
  );
}
