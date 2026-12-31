'use client';

import type { ApplicantSummary } from '@second-opinion/contracts/experts/admin';
import { Bone, Skeleton } from '@second-opinion/ui/skeleton';
import Link from 'next/link';
import { notFound, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { BackendError } from '../../lib/backend';
import { useSession } from '../auth/accounts';
import { forgetRole, readRole } from '../auth/role';
import { useVisit } from '../auth/use-visit';
import { AdminFrame } from './admin-frame';
import { ApplicantDetails, DetailsSkeleton } from './applicant-details';
import { dayText, readApplicants, statusNames, timeText } from './applicants';
import { ArrowIcon } from './icons';

export function Applications() {
  const visit = useVisit();
  const session = useSession();
  const [wasAdmin] = useState(() => readRole() === 'ADMIN');
  if (session === null) return <NoAdmin wasAdmin={wasAdmin} />;
  if (session === 'loading') return null;
  return <Page key={`${visit} ${session.user.id}`} wasAdmin={wasAdmin} />;
}

// Someone who was an admin until now starts again from home. Nobody else is told that there is a
// page here.
function NoAdmin({ wasAdmin }: { wasAdmin: boolean }) {
  const router = useRouter();
  useEffect(() => {
    forgetRole();
    router.replace('/');
  }, [router]);
  if (!wasAdmin) notFound();
  return null;
}

function Page({ wasAdmin }: { wasAdmin: boolean }) {
  const chosen = useSearchParams().get('person');
  const [applicants, setApplicants] = useState<ApplicantSummary[] | null>(null);
  // Open on a laptop before anyone is chosen. It stays the same when the list changes.
  const [first, setFirst] = useState<string | null>(null);
  const [problem, setProblem] = useState<'no-admin' | 'failed' | null>(null);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const list = await readApplicants();
      setApplicants(list);
      setFirst((now) => now ?? list[0]?.personId ?? null);
    } catch (error) {
      const isRefused = error instanceof BackendError && error.code === 'FORBIDDEN';
      if (isRefused) forgetRole();
      setProblem(isRefused ? 'no-admin' : 'failed');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (problem === 'no-admin') return <NoAdmin wasAdmin={wasAdmin} />;
  // Only someone who was an admin sees that something is loading here.
  if (!applicants && !problem && !wasAdmin) return null;
  if (!applicants && problem) {
    return (
      <main className="mx-auto w-full max-w-md px-6 pt-10">
        <p role="alert">Something went wrong. Check your connection and try again.</p>
        <button type="button" className="text-link" onClick={load}>
          Try again
        </button>
      </main>
    );
  }

  const waiting = applicants?.filter(({ status }) => status === 'WAITING') ?? [];
  const decided = applicants?.filter(({ status }) => status !== 'WAITING') ?? [];
  const shown = chosen ?? first;
  // A phone shows the list or one person. A laptop shows both.
  return (
    <AdminFrame waiting={waiting.length}>
      <main className="flex w-full min-w-0 flex-1">
        <div
          className={`w-full pt-4 pb-7 lg:block lg:w-70 lg:shrink-0 lg:border-r lg:border-line lg:pt-11 xl:w-80 ${chosen ? 'hidden' : ''}`}
        >
          <h1 className="px-6 text-title font-semibold">Applications</h1>
          {problem && (
            <p role="alert" className="mt-4 px-6 text-small text-red">
              This list may be out of date. Load the page again.
            </p>
          )}
          {applicants ? (
            <People title="Waiting" people={waiting} shown={shown} />
          ) : (
            <PeopleSkeleton />
          )}
          {decided.length > 0 && <People title="Decided" people={decided} shown={shown} />}
        </div>
        {(shown || !applicants) && (
          <div
            className={`w-full min-w-0 px-6 pt-4 pb-7 lg:block lg:flex-1 lg:px-8 lg:pt-11 xl:px-14 ${chosen ? '' : 'hidden'}`}
          >
            {shown ? (
              <ApplicantDetails key={shown} id={shown} onDecided={load} />
            ) : (
              <DetailsSkeleton />
            )}
          </div>
        )}
      </main>
    </AdminFrame>
  );
}

function PeopleSkeleton() {
  return (
    <Skeleton className="mt-6">
      <Bone className="mx-6 mb-2 h-6 w-28" />
      {['w-28', 'w-36', 'w-24'].map((width) => (
        <div key={width} className="flex items-center gap-3 px-6 py-3.5">
          <Bone shape="circle" className="size-11 shrink-0" />
          <div>
            <Bone className={`h-5 ${width}`} />
            <Bone className="mt-1.5 h-4 w-20" />
          </div>
        </div>
      ))}
    </Skeleton>
  );
}

// Of the first and the last name.
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return ends.map((word) => [...word][0].toUpperCase()).join('');
}

function subtitle({ status, sentAt, lastDecision }: ApplicantSummary): string {
  if (status === 'WAITING') return sentAt ? timeText(sentAt) : 'Not sent yet';
  if (!lastDecision) return statusNames[status];
  return `${statusNames[status]} by ${lastDecision.by}, ${dayText(lastDecision.at)}`;
}

function People({
  title,
  people,
  shown,
}: {
  title: string;
  people: ApplicantSummary[];
  shown: string | null;
}) {
  return (
    <section className="mt-6">
      <h2 className="px-6 text-heading font-semibold">
        {title} ({people.length})
      </h2>
      {people.length === 0 && <p className="mt-1 px-6">Nobody is waiting.</p>}
      <ul className="mt-2">
        {people.map((person) => (
          <li key={person.personId}>
            <Link
              href={`/admin/applications?person=${person.personId}`}
              aria-current={person.personId === shown ? 'true' : undefined}
              className="group block px-6 wrap-anywhere transition-colors duration-200 lg:hover:bg-soft lg:aria-current:bg-mint"
            >
              <span className="flex items-center gap-3 py-3.5 max-lg:border-b max-lg:border-line">
                <span
                  aria-hidden="true"
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-mint font-semibold text-green-dark lg:group-aria-current:bg-white"
                >
                  {initials(person.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{person.name}</span>
                  <span className="block text-small first-letter:uppercase">
                    {subtitle(person)}
                  </span>
                </span>
                <span className="lg:hidden">
                  <ArrowIcon />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
