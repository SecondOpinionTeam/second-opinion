import { TextButton } from '@second-opinion/ui/text-button';
import { waitText } from './use-form';
import { useSecondsLeft } from './use-seconds-left';

// Counts down until another code is allowed, then offers the button.
export function NewCode({
  allowedAt,
  busy,
  disabled,
  onSend,
}: {
  allowedAt: number;
  busy: boolean;
  disabled: boolean;
  onSend: () => void;
}) {
  const seconds = useSecondsLeft(allowedAt);

  return (
    <div className="mt-2 flex min-h-11 items-center">
      {seconds === 0 ? (
        <TextButton busy={busy} disabled={disabled} onClick={onSend}>
          Send a new code
        </TextButton>
      ) : (
        seconds && <p>You can send a new code in {waitText(seconds)}.</p>
      )}
    </div>
  );
}
