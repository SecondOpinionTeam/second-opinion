import { isAuthApiError } from '@supabase/auth-js';
import { useEffect, useRef, useState } from 'react';
import { BackendError } from '../../lib/backend';

export function waitText(seconds: number): string {
  if (seconds > 90) return `${Math.ceil(seconds / 60)} minutes`;
  return seconds === 1 ? '1 second' : `${seconds} seconds`;
}

const messages: Record<string, string> = {
  otp_expired: 'That code is wrong or too old. Check your email, or send a new one.',
  over_email_send_rate_limit: 'Please wait a little, then try again.',
  over_request_rate_limit: 'Too many tries. Please wait a few minutes.',
  validation_failed: 'Check the email address.',
  email_address_invalid: 'Check the email address.',
  EMAIL_NOT_SENT: 'We couldn’t send the email. Please try again in a moment.',
};

function explain(error: unknown): string | undefined {
  if (isAuthApiError(error)) return messages[error.code ?? ''];
  if (!(error instanceof BackendError)) return;
  if (!error.waitSeconds) return messages[error.code];
  return `Too many tries. Please wait ${waitText(error.waitSeconds)}.`;
}

// Runs one form: one action at a time, with each error next to the field it is about.
export function useForm<FieldName extends string>() {
  type Errors = Partial<Record<FieldName | 'form', string>>;
  const form = useRef<HTMLFormElement>(null);
  const [pressed, setPressed] = useState<'main' | 'other' | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failures, setFailures] = useState(0);

  // Takes the person to the first field that needs fixing.
  useEffect(() => {
    if (failures) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failures]);

  function fail(next: Errors) {
    setErrors(next);
    setFailures((count) => count + 1);
  }

  // Checks first, then acts. If the action fails for a known reason, "about" is where it shows. Say
  // 'other' for an action that isn't the form's main one, so the right button shows that it works.
  async function run(
    checks: Errors,
    about: FieldName,
    action: () => Promise<void>,
    button: 'main' | 'other' = 'main',
  ) {
    if (pressed) return;
    if (Object.values(checks).some(Boolean)) return fail(checks);
    setPressed(button);
    setErrors({});
    try {
      await action();
    } catch (error) {
      const text = explain(error);
      fail(
        (text
          ? { [about]: text }
          : { form: 'Something went wrong. Check your connection and try again.' }) as Errors,
      );
    } finally {
      setPressed(null);
    }
  }

  const clear = (field: FieldName) => setErrors((now) => ({ ...now, [field]: undefined }));
  return {
    form,
    busy: pressed !== null,
    mainBusy: pressed === 'main',
    otherBusy: pressed === 'other',
    errors,
    run,
    clear,
    clearAll: () => setErrors({}),
  };
}
