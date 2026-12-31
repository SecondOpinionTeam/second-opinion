'use client';

import type { Consultation } from '@second-opinion/contracts/consultations';
import { Header } from '@second-opinion/ui/header';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { accounts } from '../auth/accounts';
import { myHome, useRole } from '../auth/role';
import { useVisit } from '../auth/use-visit';
import { QuestionForm } from './question-form';
import { RequestSent } from './request-sent';
import { readOpenRequest } from './requests';

export function Ask() {
  const router = useRouter();
  const visit = useVisit();
  // Experts may ask another expert. Admins have nothing to do here.
  const isAdmin = useRole() === 'ADMIN';

  useEffect(() => {
    if (isAdmin) router.replace(myHome());
  }, [isAdmin, router]);

  return isAdmin ? null : <Visit key={visit} />;
}

// If this can't be found out quickly, show the form. The backend still allows only one request.
async function findOpenRequest(): Promise<Consultation | null> {
  try {
    const { data } = await accounts().getSession();
    return data.session && (await readOpenRequest(AbortSignal.timeout(4000)));
  } catch {
    return null;
  }
}

// Shows the request that is still going on, or else the form.
function Visit() {
  const [request, setRequest] = useState<Consultation | null | 'loading'>('loading');

  useEffect(() => {
    let left = false;
    findOpenRequest().then((found) => !left && setRequest(found));
    return () => {
      left = true;
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      {request === 'loading' && (
        <p role="status" className="mx-auto w-full max-w-md px-6 pt-10 lg:pt-20">
          One moment…
        </p>
      )}
      {request === null && <QuestionForm onSent={setRequest} />}
      {request !== null && request !== 'loading' && (
        <RequestSent request={request} onChange={setRequest} onAgain={() => setRequest(null)} />
      )}
    </div>
  );
}
