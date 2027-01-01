'use client';

import { BackButton } from '@second-opinion/ui/back-button';
import { ErrorText, Field } from '@second-opinion/ui/field';
import { Header } from '@second-opinion/ui/header';
import { SubmitButton } from '@second-opinion/ui/submit-button';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { forgetDraft } from '../ask/draft';
import { accounts, useSession } from './accounts';
import { changeProfile, nameError, readProfile } from './profile';
import { useForm } from './use-form';
import { useVisit } from './use-visit';

export function Account() {
  return <Details key={useVisit()} />;
}

function Details() {
  const router = useRouter();
  const session = useSession();
  const [name, setName] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const { form, busy, errors, run, clear } = useForm<'name'>();
  const leaving = useForm<'form'>();
  const signedOut = session === null;

  useEffect(() => {
    if (signedOut) router.replace('/sign-in');
  }, [signedOut, router]);

  useEffect(() => {
    if (name !== null || failed) return;
    let left = false;
    readProfile()
      .then((profile) => {
        if (left) return;
        // They left before giving a name. That step is on the sign-in page.
        if (profile.name) setName(profile.name);
        else router.replace('/sign-in');
      })
      .catch(() => !left && setFailed(true));
    return () => {
      left = true;
    };
  }, [name, failed, router]);

  function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    run({ name: nameError(name ?? '') }, 'name', async () => {
      setName((await changeProfile({ name: name ?? '' })).name);
      setSaved(true);
    });
  }

  function signOut() {
    setSaved(false);
    leaving.run({}, 'form', async () => {
      // Only this browser. Other devices stay signed in.
      const { error } = await accounts().signOut({ scope: 'local' });
      if (error) throw error;
      forgetDraft();
      // Loads the page completely, so nothing private stays in memory for the next person.
      window.location.replace('/');
    });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-3 pb-7 lg:pt-12">
        <BackButton onClick={() => router.push('/')} />
        <h1 className="mt-2 text-title font-semibold">Your account</h1>
        {session !== 'loading' && session && (
          <dl className="mt-5">
            <dt className="text-small font-semibold">Email</dt>
            <dd className="wrap-anywhere">{session.user.email}</dd>
          </dl>
        )}
        {name === null && !failed && (
          <p role="status" className="mt-5">
            Loading your name…
          </p>
        )}
        {failed && (
          <div className="mt-5">
            <p role="alert">We couldn’t load your name.</p>
            <button type="button" className="text-link" onClick={() => setFailed(false)}>
              Try again
            </button>
          </div>
        )}
        {name !== null && (
          <form ref={form} noValidate onSubmit={save}>
            <Field
              label="Your name"
              value={name}
              error={errors.name}
              onChange={(event) => {
                clear('name');
                setSaved(false);
                setName(event.target.value);
              }}
              autoComplete="name"
              required
              maxLength={60}
            />
            <SubmitButton busy={busy} className="mt-5">
              Save
            </SubmitButton>
            {saved && (
              <p role="status" className="mt-3 flex animate-appear items-center gap-2">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                  className="fill-none stroke-green stroke-[2.5]"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 10.5l4 4 8-9" />
                </svg>
                Your name is saved.
              </p>
            )}
          </form>
        )}
        <ErrorText>{errors.form ?? leaving.errors.form}</ErrorText>
        <button
          type="button"
          className="text-link mt-auto self-center lg:mt-5"
          disabled={busy || leaving.busy}
          onClick={signOut}
        >
          Sign out
        </button>
      </main>
    </div>
  );
}
