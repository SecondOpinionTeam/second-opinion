import type { ExpertStatus } from '@second-opinion/contracts/auth';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

// Rejected people see the form again instead.
const texts: Record<Exclude<ExpertStatus, 'REJECTED'>, [title: string, text: string]> = {
  WAITING: ['We’re checking your application', 'Come back to this page to see our answer.'],
  APPROVED: ['You’re approved', 'Taking calls isn’t open yet. Please check back later.'],
  SUSPENDED: ['Your expert account is paused', 'You can’t take calls right now.'],
};

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

export function ApplicationStatus({
  status,
  sentAt,
}: {
  status: keyof typeof texts;
  sentAt: string | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [title, text] = texts[status];

  // Screen readers read the new title out.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 animate-appear flex-col px-6 pt-10 pb-7 lg:pt-20">
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-balance text-title font-semibold outline-none"
      >
        {title}
      </h1>
      <p className="mt-2">{text}</p>
      {status === 'WAITING' && sentAt && (
        <p className="mt-2 text-small">Sent on {day.format(new Date(sentAt))}</p>
      )}
      <Link href="/" className="main-button mt-7">
        Go to home
      </Link>
    </main>
  );
}
