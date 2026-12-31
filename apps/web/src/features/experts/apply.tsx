'use client';

import type { MyApplication } from '@second-opinion/contracts/experts';
import { BackButton } from '@second-opinion/ui/back-button';
import { Header } from '@second-opinion/ui/header';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { BackendError } from '../../lib/backend';
import { useSession } from '../auth/accounts';
import { useVisit } from '../auth/use-visit';
import { ApplicationForm } from './application-form';
import { ApplicationSent } from './application-sent';
import { readApplication } from './applications';

export function Apply() {
  const visit = useVisit();
  const session = useSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      {session === 'loading' && <Moment />}
      {session === null && <Welcome />}
      {session !== 'loading' && session && <MyPage key={`${visit} ${session.user.id}`} />}
    </div>
  );
}

const page = 'mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-10 pb-7 lg:pt-20';

function Moment() {
  return (
    <p role="status" className={page}>
      One moment…
    </p>
  );
}

// For people who are signed out, or never finished signing up. The draft has to belong to someone.
function Welcome() {
  const router = useRouter();
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-3 pb-7 lg:pt-12">
      <BackButton onClick={() => router.push('/')} />
      <div className="mt-2 animate-appear">
        <h1 className="text-balance text-title font-semibold">
          Help people choose the right laptop
        </h1>
        <p className="mt-2">Take five-minute calls when you’re free.</p>
        <p className="mt-4 mb-7">
          First sign in or create an account, so you can stop and finish your application later.
        </p>
        <Link href="/sign-in?next=apply" className="main-button">
          Continue
        </Link>
      </div>
    </main>
  );
}

// Approved and paused experts have their own page.
function Approved() {
  const router = useRouter();
  useEffect(() => router.replace('/expert'), [router]);
  return <Moment />;
}

type State = MyApplication | 'loading' | 'failed' | 'no-profile';

// The form, or how the application is going.
function MyPage() {
  const [state, setState] = useState<State>('loading');

  const load = useCallback(async () => {
    try {
      setState(await readApplication());
    } catch (error) {
      const isNew = error instanceof BackendError && error.code === 'PROFILE_INCOMPLETE';
      setState(isNew ? 'no-profile' : 'failed');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (state === 'loading') return <Moment />;
  if (state === 'no-profile') return <Welcome />;
  if (state === 'failed') {
    return (
      <main className={page}>
        <h1 className="text-title font-semibold">We couldn’t open your application</h1>
        <p className="mt-2 mb-7">Check your connection and try again.</p>
        <button
          type="button"
          className="main-button"
          onClick={() => {
            setState('loading');
            load();
          }}
        >
          Try again
        </button>
      </main>
    );
  }
  if (state.status === null || state.status === 'REJECTED') {
    return <ApplicationForm application={state} onSent={setState} />;
  }
  if (state.status === 'WAITING') return <ApplicationSent sentAt={state.sentAt} />;
  return <Approved />;
}
