import { waitText } from './use-form';
import { useSecondsLeft } from './use-seconds-left';

// Counts down until another code is allowed, then offers the button.
export function NewCode({
  allowedAt,
  disabled,
  onSend,
}: {
  allowedAt: number;
  disabled: boolean;
  onSend: () => void;
}) {
  const seconds = useSecondsLeft(allowedAt);

  return (
    <div className="mt-2 flex min-h-11 items-center">
      {seconds === 0 ? (
        <button type="button" className="text-link" disabled={disabled} onClick={onSend}>
          Send a new code
        </button>
      ) : (
        seconds && <p>You can send a new code in {waitText(seconds)}.</p>
      )}
    </div>
  );
}
