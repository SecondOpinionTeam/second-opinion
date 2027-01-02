'use client';

import { codeWaitSchema, emailSchema } from '@second-opinion/contracts/auth';
import { BackButton } from '@second-opinion/ui/back-button';
import { Checkbox, ErrorText, Field } from '@second-opinion/ui/field';
import { Header } from '@second-opinion/ui/header';
import { SubmitButton } from '@second-opinion/ui/submit-button';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useLayoutEffect, useState } from 'react';
import { BackendError, callBackend } from '../../lib/backend';
import { accounts, callPrivate } from './accounts';
import { forgetCodeStep, readCodeStep, rememberCodeStep } from './code-step';
import { NewCode } from './new-code';
import { nextPage } from './next-page';
import { changeProfile, nameError, readProfile } from './profile';
import { myHome } from './role';
import { useForm } from './use-form';
import { useSecondsLeft } from './use-seconds-left';
import { useVisit } from './use-visit';

type Step = 'sign-in' | 'create' | 'code' | 'name';

type Start = 'sign-in' | 'create';

const titles: Record<Step, string> = {
  'sign-in': 'Sign in with your email',
  create: 'Create an account',
  code: 'Check your email',
  name: 'One last step',
};

const buttons: Record<Step, string> = {
  'sign-in': 'Send code',
  create: 'Send code',
  code: 'Sign in',
  name: 'Finish',
};

// How long until this email may have another code. If we can't find out, it is at most a minute for
// most people, and asking too early is harmless.
async function readWait(email: string): Promise<number> {
  try {
    const wait = await callBackend('/v1/sign-in/codes/wait', codeWaitSchema, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return wait.waitSeconds;
  } catch {
    return 60;
  }
}

export function SignIn() {
  return <Steps key={useVisit()} />;
}

// All steps are one page that keeps what was typed. So an email typed under "Sign in" is still
// there under "Create an account", and it never appears in the address bar.
function Steps() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('sign-in');
  const [start, setStart] = useState<Start>('sign-in');
  // Which way the new step slides in. The first one doesn't.
  const [slide, setSlide] = useState('');
  const [ready, setReady] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState('');
  // The last code we sent: where to, when, and when the next one is allowed.
  const [sent, setSent] = useState({ to: '', at: 0, nextAt: 0 });
  const [resent, setResent] = useState(false);
  // When this email may have another code, if we had to refuse one.
  const [refusedUntil, setRefusedUntil] = useState(0);
  const minutesLeft = Math.ceil((useSecondsLeft(refusedUntil) ?? 0) / 60);
  const { form, mainBusy, otherBusy, errors, run, clear, clearAll } = useForm<
    'name' | 'email' | 'terms' | 'code'
  >();
  const isNew = step === 'create' || step === 'name';
  const asksEmail = step === 'create' || step === 'sign-in';

  // Continues where this tab was, before anything is visible.
  useLayoutEffect(() => {
    const saved = readCodeStep();
    if (saved) {
      setStart(saved.start);
      setName(saved.name);
      setAgreed(saved.agreed);
      setEmail(saved.sent.to);
      setSent(saved.sent);
      setStep('code');
    }
    setReady(true);
  }, []);

  // Someone already signed in doesn't need this page, unless they left before giving a name.
  useEffect(() => {
    accounts()
      .getSession()
      .then(async ({ data }) => {
        if (!data.session) return;
        forgetCodeStep();
        const profile = await readProfile();
        if (profile.name) router.replace(nextPage() ?? '/account');
        else setStep('name');
      })
      .catch(() => router.replace('/account'));
  }, [router]);

  // Each step starts with its first box ready to type in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a step appears
  useEffect(() => {
    form.current?.querySelector('input')?.focus();
  }, [step, ready]);

  function go(next: Step, back = false) {
    clearAll();
    setSlide(back ? 'animate-step-back' : 'animate-step-forward');
    setResent(false);
    setRefusedUntil(0);
    setCode('');
    setStep(next);
  }

  // Says the same thing whether or not the account exists, so nobody can use this page to find
  // out who has one. The accounts service creates a missing account.
  // Returns 0, or when to try again if this email has had too many codes.
  async function sendCode(from: Start): Promise<number> {
    const to = emailSchema.parse(email);
    const { error } = await accounts().signInWithOtp({ email: to });
    // The accounts service answers, but the email couldn't be sent, or our backend didn't reply to it.
    const notSent = (error?.status ?? 0) >= 500 || error?.code?.startsWith('hook_');
    if (notSent) throw new BackendError('EMAIL_NOT_SENT');
    if (error && error.status !== 429) throw error;
    // The backend counts the codes, also those that other tabs and devices asked for.
    const waitSeconds = await readWait(to);
    const nextAt = Date.now() + waitSeconds * 1000;
    if (error) {
      if (waitSeconds) return nextAt;
      throw error;
    }
    keepSent(from, { to, at: Date.now(), nextAt });
    setCode('');
    return 0;
  }

  // Also remembered for when the page loads again.
  function keepSent(from: Start, now: typeof sent) {
    setSent(now);
    rememberCodeStep({ start: from, name, agreed, sent: now });
  }

  async function sendAgain() {
    const tryAgainAt = await sendCode(start);
    // Another browser used up the codes, so the countdown starts again.
    if (tryAgainAt) keepSent(start, { ...sent, nextAt: tryAgainAt });
    else setResent(true);
    form.current?.querySelector('input')?.focus();
  }

  async function checkCode() {
    // If the code was accepted but the next request failed, a second try must not use it again.
    const { data } = await accounts().getSession();
    if (data.session?.user.email !== sent.to) {
      const { error } = await accounts().verifyOtp({ email: sent.to, token: code, type: 'email' });
      if (error) throw error;
    }
    forgetCodeStep();
    const [profile] = await Promise.all([
      readProfile(),
      // Starts the limit on codes again. If this fails, it ends by itself within an hour.
      callPrivate('/v1/sign-in/codes', codeWaitSchema, { method: 'DELETE' }).catch(() => null),
    ]);
    if (!profile.name) {
      if (start !== 'create') return go('name');
      await changeProfile({ name, acceptsTerms: true });
    }
    router.replace(nextPage() ?? myHome());
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setResent(false);
    if (step === 'code') {
      const problem = code.length === 6 ? undefined : 'Type all 6 digits.';
      return run({ code: problem }, 'code', checkCode);
    }

    const validEmail = emailSchema.safeParse(email);
    const emailProblem = email.trim()
      ? 'Type a full email, like name@example.com.'
      : 'Type your email.';
    const checks = {
      name: isNew ? nameError(name) : undefined,
      email: asksEmail && !validEmail.success ? emailProblem : undefined,
      terms: isNew && !agreed ? 'Please tick this box to continue.' : undefined,
    };
    if (step === 'name') {
      return run(checks, 'name', async () => {
        await changeProfile({ name, acceptsTerms: true });
        router.replace(nextPage() ?? myHome());
      });
    }
    run(checks, 'email', async () => {
      setStart(step);
      // Going back and forth within a minute: the code we just sent still works.
      const justSent = sent.to === validEmail.data && Date.now() - sent.at < 60_000;
      if (justSent) rememberCodeStep({ start: step, name, agreed, sent });
      else {
        const tryAgainAt = await sendCode(step);
        if (tryAgainAt) {
          setRefusedUntil(tryAgainAt);
          form.current?.querySelector<HTMLElement>('[type="email"]')?.focus();
          return;
        }
      }
      go('code');
    });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-3 pb-7 lg:pt-12">
        <BackButton
          onClick={() => {
            if (step === 'code') {
              forgetCodeStep();
              go(start, true);
            } else if (step === 'create') go('sign-in', true);
            else router.push(nextPage() ?? myHome());
          }}
        />
        <form
          ref={form}
          noValidate
          onSubmit={submit}
          className={`mt-2 flex flex-1 flex-col lg:flex-none ${ready ? '' : 'invisible'}`}
        >
          <div key={step} className={`flex flex-1 flex-col ${slide}`}>
            <h1 className="text-title font-semibold">{titles[step]}</h1>
            {asksEmail && <p className="mt-2">No password. We’ll send you a code.</p>}
            {step === 'name' && <p className="mt-2">You’re signed in. Tell us who you are.</p>}
            {step === 'code' && (
              <p className="mt-2 wrap-anywhere">
                We sent a 6-digit code to <strong className="font-semibold">{sent.to}</strong>. It
                works for 10 minutes.
              </p>
            )}

            {isNew && (
              <Field
                label="Your name"
                value={name}
                error={errors.name}
                onChange={(event) => {
                  clear('name');
                  setName(event.target.value);
                }}
                autoComplete="name"
                maxLength={60}
                required
              />
            )}
            {asksEmail && (
              <Field
                label="Email"
                type="email"
                value={email}
                error={
                  errors.email ??
                  // Screen readers say it once, not again every minute.
                  (minutesLeft > 0 && (
                    <span aria-live="off">
                      You can ask for another code in{' '}
                      {minutesLeft === 1 ? '1 minute' : `${minutesLeft} minutes`}.
                    </span>
                  ))
                }
                onChange={(event) => {
                  clear('email');
                  setRefusedUntil(0);
                  setEmail(event.target.value);
                }}
                autoComplete="email"
                maxLength={254}
                required
              />
            )}
            {isNew && (
              <Checkbox
                checked={agreed}
                error={errors.terms}
                onChange={(event) => {
                  clear('terms');
                  setAgreed(event.target.checked);
                }}
                required
              >
                I have read and agree to Second Opinion’s{' '}
                <Link
                  href="/terms"
                  target="_blank"
                  className="font-semibold text-green underline underline-offset-3"
                >
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link
                  href="/privacy"
                  target="_blank"
                  className="font-semibold text-green underline underline-offset-3"
                >
                  Privacy Policy
                </Link>
                .
              </Checkbox>
            )}
            {step === 'code' && (
              <>
                <Field
                  label="6-digit code"
                  value={code}
                  error={errors.code}
                  onChange={(event) => {
                    clear('code');
                    setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  className="text-title font-semibold"
                />
                <NewCode
                  allowedAt={sent.nextAt}
                  busy={otherBusy}
                  disabled={mainBusy}
                  onSend={() => run({}, 'code', sendAgain, 'other')}
                />
                {resent && (
                  <p role="status" className="animate-appear">
                    We sent a new code. Use the latest one.
                  </p>
                )}
              </>
            )}

            <ErrorText>{errors.form}</ErrorText>
            <div className="mt-auto flex flex-col items-center gap-2 pt-5 lg:mt-3">
              <SubmitButton busy={mainBusy} disabled={otherBusy || (asksEmail && minutesLeft > 0)}>
                {buttons[step]}
              </SubmitButton>
              {step === 'sign-in' && (
                <button type="button" className="text-link" onClick={() => go('create')}>
                  New here? Create an account
                </button>
              )}
              {step === 'create' && (
                <button type="button" className="text-link" onClick={() => go('sign-in', true)}>
                  Already have an account? Sign in
                </button>
              )}
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
