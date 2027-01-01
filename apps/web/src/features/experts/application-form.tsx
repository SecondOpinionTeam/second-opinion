import type { MyApplication } from '@second-opinion/contracts/experts';
import { BackButton } from '@second-opinion/ui/back-button';
import {
  Checkbox,
  Choices,
  ErrorText,
  Field,
  ManyChoices,
  TextArea,
} from '@second-opinion/ui/field';
import { SubmitButton } from '@second-opinion/ui/submit-button';
import { TextButton } from '@second-opinion/ui/text-button';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { BackendError } from '../../lib/backend';
import { useForm } from '../auth/use-form';
import {
  type Answers,
  answersFrom,
  applicationFrom,
  draftFrom,
  draftProblems,
  experienceNames,
  hourNames,
  problemsIn,
} from './answers';
import { readApplication, saveDraft, sendApplication } from './applications';

const yesOrNo = { NO: 'No', YES: 'Yes' };

export function ApplicationForm({
  application,
  onSent,
}: {
  application: MyApplication;
  onSent: (application: MyApplication) => void;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(() => answersFrom(application.answers));
  const [agreed, setAgreed] = useState(false);
  // What the backend has. Someone may type on while it is being saved.
  const [savedAnswers, setSavedAnswers] = useState<Answers | null>(null);
  const { form, mainBusy, otherBusy, errors, run, clear } = useForm<
    keyof Answers | 'terms' | 'form'
  >();
  const isRejected = application.status === 'REJECTED';

  function change<Name extends keyof Answers>(name: Name, to: Answers[Name]) {
    clear(name);
    setAnswers((now) => ({ ...now, [name]: to }));
  }

  // It may already be sent, from another device or by a tap whose reply got lost. Show that one.
  async function orShowSent(action: () => Promise<void>) {
    try {
      await action();
    } catch (error) {
      if (!(error instanceof BackendError) || error.code !== 'APPLICATION_LOCKED') throw error;
      onSent(await readApplication());
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSavedAnswers(null);
    const terms = agreed ? undefined : 'Tick the box to agree.';
    run({ ...problemsIn(answers), terms }, 'form', () =>
      orShowSent(async () => onSent(await sendApplication(applicationFrom(answers)))),
    );
  }

  function save() {
    setSavedAnswers(null);
    const saving = () =>
      orShowSent(async () => {
        await saveDraft(draftFrom(answers));
        setSavedAnswers(answers);
      });
    run(draftProblems(answers), 'form', saving, 'other');
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-3 pb-7 lg:max-w-270 lg:px-8 lg:pt-12">
      <BackButton onClick={() => router.push('/')} />
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        className="mt-2 flex flex-1 animate-appear flex-col lg:flex-none"
      >
        <h1 className="text-balance text-title font-semibold">
          {isRejected ? 'Please change your application' : 'Help people choose the right laptop'}
        </h1>
        <p className="mt-2">
          {isRejected
            ? 'We couldn’t approve it yet. You can correct it and send it again.'
            : 'Take five-minute calls when you’re free.'}
        </p>
        {application.feedback && (
          <p className="mt-4 rounded-[14px] bg-amber-light px-4 py-3.5 whitespace-pre-line text-amber">
            {application.feedback}
          </p>
        )}
        <div className="lg:mt-1 lg:grid lg:grid-cols-2 lg:gap-x-18">
          <div>
            <Choices
              label="Years of experience with laptops"
              options={experienceNames}
              value={answers.experience}
              error={errors.experience}
              onChoose={(experience) => change('experience', experience)}
              required
            />
            <TextArea
              label="What can you help with?"
              value={answers.skills}
              error={errors.skills}
              onChange={(event) => change('skills', event.target.value)}
              maxLength={1000}
              required
              className="h-28 lg:h-35"
            />
            <Field
              label="WhatsApp number, so we can reach you"
              type="tel"
              placeholder="0300 1234567"
              value={answers.phone}
              error={errors.phone}
              onChange={(event) => change('phone', event.target.value)}
              autoComplete="tel"
              maxLength={30}
              required
            />
          </div>
          <div>
            <Choices
              label="Do you own, work for or earn from a laptop shop?"
              options={yesOrNo}
              value={answers.shop}
              error={errors.shop}
              onChoose={(shop) => change('shop', shop)}
              required
            />
            {answers.shop === 'YES' && (
              <div className="animate-appear">
                <Field
                  label="Which shop, and what do you do there?"
                  value={answers.shopDetails}
                  error={errors.shopDetails}
                  onChange={(event) => change('shopDetails', event.target.value)}
                  autoComplete="off"
                  maxLength={200}
                  required
                />
              </div>
            )}
            <ManyChoices
              label="When can you take calls? Choose all that fit."
              options={hourNames}
              values={answers.hours}
              error={errors.hours}
              onChoose={(hour) =>
                change(
                  'hours',
                  answers.hours.includes(hour)
                    ? answers.hours.filter((other) => other !== hour)
                    : [...answers.hours, hour],
                )
              }
              required
            />
            <Checkbox
              checked={agreed}
              error={errors.terms}
              onChange={(event) => {
                clear('terms');
                setAgreed(event.target.checked);
              }}
              required
            >
              I agree to the{' '}
              <Link
                href="/expert-terms"
                target="_blank"
                className="font-semibold text-green underline underline-offset-3"
              >
                expert terms
              </Link>{' '}
              and won’t promote any shop.
            </Checkbox>
          </div>
        </div>
        <div className="mt-auto pt-6 lg:mt-9 lg:flex lg:items-center lg:gap-12 lg:border-t lg:border-line lg:pt-7">
          <div className="lg:flex-1">
            <ErrorText>{errors.form}</ErrorText>
            <p role="status" className="text-small font-semibold text-green">
              {savedAnswers === answers && 'Saved. You can close this page and finish later.'}
            </p>
            {savedAnswers && savedAnswers !== answers && (
              <p role="status" className="text-small">
                Your latest changes aren’t saved yet.
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-col items-center gap-2 lg:mt-0 lg:w-70">
            <SubmitButton busy={mainBusy} disabled={otherBusy}>
              Send application
            </SubmitButton>
            <TextButton busy={otherBusy} disabled={mainBusy} onClick={save}>
              Save and finish later
            </TextButton>
          </div>
        </div>
      </form>
    </main>
  );
}
