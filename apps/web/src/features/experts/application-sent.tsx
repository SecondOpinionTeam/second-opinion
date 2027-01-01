import Link from 'next/link';
import { useEffect, useRef } from 'react';

const day = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'long' });

export function ApplicationSent({ sentAt }: { sentAt: string | null }) {
  const heading = useRef<HTMLHeadingElement>(null);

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
        We’re checking your application
      </h1>
      <p className="mt-2">Come back to this page to see our answer.</p>
      {sentAt && <p className="mt-2 text-small">Sent on {day.format(new Date(sentAt))}</p>}
      <Link href="/" className="main-button mt-7">
        Go to home
      </Link>
    </main>
  );
}
