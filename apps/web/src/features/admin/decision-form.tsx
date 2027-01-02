import type { ExpertStatus } from '@second-opinion/contracts/auth';
import { type Applicant, reasonSchema } from '@second-opinion/contracts/experts/admin';
import { ErrorText, TextArea } from '@second-opinion/ui/field';
import { SubmitButton } from '@second-opinion/ui/submit-button';
import { type FormEvent, useState } from 'react';
import { BackendError } from '../../lib/backend';
import { textProblem } from '../../lib/text-problem';
import { useForm } from '../auth/use-form';
import { readApplicant, sendDecision } from './applicants';

// The decisions that need a reason ask for it in a second step, so one wrong tap can't make them.
const withReason = {
  REJECTED: { open: 'Reject', send: 'Reject application', label: 'Why? The expert will see this.' },
  SUSPENDED: { open: 'Suspend', send: 'Suspend expert', label: 'Why? Only admins will see this.' },
};

const notes: Record<ExpertStatus, string> = {
  WAITING: '',
  APPROVED: 'Approved.',
  REJECTED: 'Rejected. They can correct it and send it again.',
  SUSPENDED: 'Suspended. They can’t take calls now.',
};

export function DecisionForm({
  applicant,
  onChange,
}: {
  applicant: Applicant;
  onChange: (applicant: Applicant, note: string) => void;
}) {
  const { personId, status, sentAt, isOwn, decisions } = applicant;
  const lastDecisionId = decisions[0]?.id ?? null;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const { form, busy, errors, run, clear, clearAll } = useForm<'reason' | 'form'>();

  if (isOwn) return <p className="mt-6">Another admin must decide on your own application.</p>;
  if (status === 'REJECTED') return null;

  const next = status === 'APPROVED' ? 'SUSPENDED' : 'REJECTED';
  const texts = withReason[next];

  async function decide(to: ExpertStatus) {
    try {
      const seen = { from: status, sentAt, lastDecisionId };
      const decision = { ...seen, to, reason: asking ? reason.trim() : null };
      onChange(await sendDecision(personId, decision), notes[to]);
    } catch (error) {
      if (!(error instanceof BackendError) || error.code !== 'ALREADY_DECIDED') throw error;
      onChange(await readApplicant(personId), 'This has just changed. Here is the latest.');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!asking) return run({}, 'form', () => decide('APPROVED'));
    const problem = textProblem(reasonSchema, reason, 'Type the reason.');
    run({ reason: problem }, 'form', () => decide(next));
  }

  const ask = (now: boolean) => {
    clearAll();
    setAsking(now);
  };

  return (
    <form ref={form} noValidate onSubmit={submit} className="mt-6">
      {asking && (
        <div className="animate-appear">
          <TextArea
            label={texts.label}
            value={reason}
            error={errors.reason}
            onChange={(event) => {
              clear('reason');
              setReason(event.target.value);
            }}
            maxLength={500}
            required
            autoFocus
            className="h-28"
          />
        </div>
      )}
      <ErrorText>{errors.form}</ErrorText>
      <div className={`flex flex-col gap-3 lg:flex-row ${asking ? 'mt-4' : ''}`}>
        {(asking || status !== 'APPROVED') && (
          <SubmitButton busy={busy} className="lg:w-55">
            {asking ? texts.send : status === 'SUSPENDED' ? 'Bring back' : 'Approve'}
          </SubmitButton>
        )}
        {(asking || status !== 'SUSPENDED') && (
          <button
            type="button"
            className="second-button lg:w-40"
            disabled={busy}
            onClick={() => ask(!asking)}
          >
            {asking ? 'Cancel' : texts.open}
          </button>
        )}
      </div>
    </form>
  );
}
