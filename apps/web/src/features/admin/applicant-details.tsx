import type { Applicant } from '@second-opinion/contracts/experts/admin';
import { BackButton } from '@second-opinion/ui/back-button';
import { Bone, Skeleton } from '@second-opinion/ui/skeleton';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { BackendError } from '../../lib/backend';
import { experienceNames, hourNames, phoneText } from '../experts/answers';
import { readApplicant, statusNames, timeText } from './applicants';
import { DecisionForm } from './decision-form';
import { MailIcon, PhoneIcon, WarningIcon } from './icons';

export function ApplicantDetails({ id, onDecided }: { id: string; onDecided: () => void }) {
  const router = useRouter();
  const [applicant, setApplicant] = useState<Applicant | null>(null);
  const [problem, setProblem] = useState<'missing' | 'failed' | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setProblem(null);
    try {
      setApplicant(await readApplicant(id));
    } catch (error) {
      const code = error instanceof BackendError ? error.code : '';
      const isMissing = code === 'NOT_FOUND' || code === 'INVALID_INPUT';
      setProblem(isMissing ? 'missing' : 'failed');
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  function change(now: Applicant, text: string) {
    setApplicant(now);
    setNote(text);
    onDecided();
  }

  return (
    <section aria-label="Application" className="lg:max-w-170">
      <div className="mb-2 lg:hidden">
        <BackButton onClick={() => router.push('/admin/applications')} />
      </div>
      {!applicant && !problem && <DetailsSkeleton />}
      {problem === 'missing' && <p role="alert">There is no such application.</p>}
      {problem === 'failed' && (
        <>
          <p role="alert">Something went wrong. Check your connection and try again.</p>
          <button type="button" className="text-link" onClick={load}>
            Try again
          </button>
        </>
      )}
      {applicant && (
        <div className="animate-appear wrap-anywhere">
          <h2 className="text-title font-semibold">{applicant.name}</h2>
          <p className="mt-0.5">{state(applicant)}</p>
          <Contact {...applicant} />
          <Answers {...applicant} />
          <p role="status" className="mt-5 font-semibold text-green empty:hidden">
            {note}
          </p>
          <DecisionForm
            key={`${applicant.status} ${applicant.sentAt}`}
            applicant={applicant}
            onChange={change}
          />
          <History decisions={applicant.decisions} />
        </div>
      )}
    </section>
  );
}

export function DetailsSkeleton() {
  return (
    <Skeleton className="lg:max-w-170">
      <Bone className="h-8 w-48" />
      <Bone className="mt-1.5 h-5 w-56" />
      <Bone className="mt-4.5 mb-5 h-5 w-72" />
      {['w-24', 'w-40', 'w-64', 'w-44'].map((width) => (
        <div key={width} className="border-b border-line py-3 lg:flex lg:gap-4 lg:py-4">
          <Bone className="h-5 w-36 lg:mr-8 lg:h-6" />
          <Bone className={`h-6 max-lg:mt-1 ${width}`} />
        </div>
      ))}
    </Skeleton>
  );
}

function state({ status, sentAt }: Applicant): string {
  if (!sentAt) return statusNames[status];
  if (status === 'WAITING') return `Waiting since ${timeText(sentAt)}`;
  return `${statusNames[status]}. Sent ${timeText(sentAt)}`;
}

function Contact({ email, answers }: Applicant) {
  const phone = answers?.phone;
  const link = 'text-link inline-flex items-center gap-2 no-underline hover:underline';
  return (
    <div className="mt-2 flex flex-wrap gap-x-8">
      {email && (
        <a href={`mailto:${email}`} className={link}>
          <MailIcon />
          {email}
        </a>
      )}
      {phone && (
        <a
          href={`https://wa.me/${phone.slice(1)}`}
          target="_blank"
          rel="noreferrer"
          className={link}
        >
          <PhoneIcon />
          {phoneText(phone)}
          <span className="sr-only">on WhatsApp</span>
        </a>
      )}
    </div>
  );
}

function Answers({ answers }: Applicant) {
  if (!answers) {
    return <p className="mt-4">They are changing their application and haven’t sent it yet.</p>;
  }
  return (
    <>
      {answers.shopDetails && (
        <div className="mt-5 flex gap-2.5 text-amber">
          <span className="mt-0.5">
            <WarningIcon />
          </span>
          <p>
            <strong className="font-semibold">Linked to a shop.</strong> {answers.shopDetails}
          </p>
        </div>
      )}
      <dl className="mt-2">
        <Answer label="Years of experience">
          {answers.experience && experienceNames[answers.experience]}
        </Answer>
        <Answer label="Can take calls">
          {answers.hours.map((hour) => hourNames[hour]).join(', ')}
        </Answer>
        <Answer label="Can help with">{answers.skills}</Answer>
        {/* Replaced in #10. */}
        <Answer label="Proof">Can’t be uploaded yet</Answer>
      </dl>
    </>
  );
}

function Answer({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-line py-3 lg:flex lg:gap-4 lg:py-4">
      <dt className="max-lg:text-small lg:w-44 lg:shrink-0">{label}</dt>
      <dd className="min-w-0 font-semibold whitespace-pre-line">{children}</dd>
    </div>
  );
}

function History({ decisions }: Pick<Applicant, 'decisions'>) {
  if (decisions.length === 0) return null;
  return (
    <section className="mt-8">
      <h3 className="font-semibold">Decisions</h3>
      <ol className="mt-1">
        {decisions.map(({ id, to, by, at, reason }) => (
          <li key={id} className="border-b border-line py-3">
            <p>
              {statusNames[to]} by {by}, {timeText(at)}
            </p>
            {reason && <p className="mt-0.5 text-small whitespace-pre-line">{reason}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
