'use client';

import { Header } from '@second-opinion/ui/header';
import { Bone, Skeleton } from '@second-opinion/ui/skeleton';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AccountLink } from '../auth/account-link';
import { useSession } from '../auth/accounts';
import { readProfile } from '../auth/profile';
import { forgetRole, myHome } from '../auth/role';
import { useVisit } from '../auth/use-visit';

const texts = {
  APPROVED: ['You’re approved', 'Taking calls isn’t open yet. Please check back later.'],
  SUSPENDED: ['Your expert account is paused', 'You can’t take calls right now.'],
} as const;

// Going online and invitations come here later (#13, #56).
export function ExpertHome() {
  const router = useRouter();
  const visit = useVisit();
  const session = useSession();
  const signedOut = session === null;

  useEffect(() => {
    if (!signedOut) return;
    forgetRole();
    router.replace('/');
  }, [signedOut, router]);

  return (
    <div className="flex min-h-dvh flex-col">
      <Header>
        <AccountLink />
      </Header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-10 pb-7 lg:pt-20">
        {session && session !== 'loading' ? (
          <Status key={`${visit} ${session.user.id}`} />
        ) : (
          <StatusSkeleton />
        )}
      </main>
    </div>
  );
}

function StatusSkeleton() {
  return (
    <Skeleton>
      <Bone className="h-8 w-52" />
      <Bone className="mt-2 h-6 w-full" />
      <Bone className="mt-10 h-6 w-60" />
      <Bone shape="box" className="mt-3 h-13 w-full" />
    </Skeleton>
  );
}

function Status() {
  const router = useRouter();
  const [status, setStatus] = useState<keyof typeof texts | 'loading' | 'failed'>('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const { expertStatus } = await readProfile();
      if (expertStatus === 'APPROVED' || expertStatus === 'SUSPENDED') setStatus(expertStatus);
      else router.replace(myHome());
    } catch {
      setStatus('failed');
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  if (status === 'loading') return <StatusSkeleton />;
  if (status === 'failed') {
    return (
      <>
        <h1 className="text-title font-semibold">We couldn’t open your page</h1>
        <p className="mt-2 mb-7">Check your connection and try again.</p>
        <button type="button" className="main-button" onClick={load}>
          Try again
        </button>
      </>
    );
  }
  const [title, text] = texts[status];
  return (
    <div className="animate-appear">
      <h1 className="text-balance text-title font-semibold">{title}</h1>
      <p className="mt-2">{text}</p>
      <h2 className="mt-10 text-heading font-semibold">Buying a laptop yourself?</h2>
      <Link href="/ask" className="second-button mt-3">
        Ask another expert
      </Link>
    </div>
  );
}
