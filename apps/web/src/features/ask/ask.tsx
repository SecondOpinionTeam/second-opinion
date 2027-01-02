'use client';

import type { Consultation } from '@second-opinion/contracts/consultations';
import { Header } from '@second-opinion/ui/header';
import { FormSkeleton } from '@second-opinion/ui/skeleton';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useSession } from '../auth/accounts';
import { myHome, useRole } from '../auth/role';
import { useVisit } from '../auth/use-visit';
import { QuestionForm } from './question-form';
import { RequestSent } from './request-sent';
import { readOpenRequest } from './requests';

export function Ask() {
  const router = useRouter();
  const visit = useVisit();
  const session = useSession();
  // Experts may ask another expert. Admins have nothing to do here.
  const isAdmin = useRole() === 'ADMIN';

  useEffect(() => {
    if (isAdmin) router.replace(myHome());
  }, [isAdmin, router]);

  if (isAdmin) return null;
  const personId = session === 'loading' ? 'loading' : (session?.user.id ?? null);
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      {personId === 'loading' ? (
        <FormSkeleton />
      ) : (
        // Starts fresh for each person, so nothing typed by one stays on the screen of another.
        <Visit key={`${visit} ${personId}`} personId={personId} />
      )}
    </div>
  );
}

// If this can't be found out quickly, show the form. The backend still allows only one request.
async function findOpenRequest(personId: string | null): Promise<Consultation | null> {
  try {
    return personId ? await readOpenRequest(AbortSignal.timeout(4000)) : null;
  } catch {
    return null;
  }
}

// Shows the request that is still going on, or else the form.
function Visit({ personId }: { personId: string | null }) {
  const [request, setRequest] = useState<Consultation | null | 'loading'>('loading');

  useEffect(() => {
    let left = false;
    findOpenRequest(personId).then((found) => !left && setRequest(found));
    return () => {
      left = true;
    };
  }, [personId]);

  if (request === 'loading') return <FormSkeleton />;
  if (request === null) return <QuestionForm personId={personId} onSent={setRequest} />;
  return <RequestSent request={request} onChange={setRequest} onAgain={() => setRequest(null)} />;
}
