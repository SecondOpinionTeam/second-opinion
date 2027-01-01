import type { Consultation } from '@second-opinion/contracts/consultations';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { myHome } from '../auth/role';
import { readRequest } from './requests';

const open: Consultation['status'][] = ['SEARCHING', 'CONNECTING', 'LIVE'];
const twoMinutes = 120_000;

// A simple page until the live waiting screen is ready (#16).
export function RequestSent({
  request,
  onChange,
  onAgain,
}: {
  request: Consultation;
  onChange: (request: Consultation) => void;
  onAgain: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const { id, connectBy } = request;
  const isOpen = open.includes(request.status);

  // Asks the backend how it ended once the time is over. The phone's own clock may be wrong, so it
  // only decides when to ask, and never for longer than a request can take.
  useEffect(() => {
    if (!isOpen) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const latest = await readRequest(id).catch(() => null);
      if (left) return;
      if (latest) onChange(latest);
      timer = setTimeout(check, 5000);
    };
    const untilEnd = Date.parse(connectBy) - Date.now() + 500;
    timer = setTimeout(check, Math.min(Math.max(untilEnd, 1000), twoMinutes));
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [id, connectBy, isOpen, onChange]);

  // Screen readers read the new title out.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the title changes
  useEffect(() => {
    title.current?.focus();
  }, [isOpen]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-10 pb-7 lg:pt-20">
      <div key={String(isOpen)} className="animate-appear">
        <h1
          ref={title}
          tabIndex={-1}
          className="text-balance text-title font-semibold outline-none"
        >
          {isOpen ? 'We got your question' : 'No expert is free right now'}
        </h1>
        <p className="mt-2 mb-7">
          {isOpen
            ? 'We’re looking for an expert. This can take up to 2 minutes.'
            : 'Please try again in a few minutes.'}
        </p>
        {!isOpen && (
          <button type="button" className="main-button" onClick={onAgain}>
            Try again
          </button>
        )}
      </div>
      <Link href={myHome()} className="text-link mt-2 self-center">
        Go to home
      </Link>
    </main>
  );
}
