import { Spinner } from './spinner';

// The main button of a form. While it works, it can't be pressed again and says so. It can also
// be switched off, when something else on the screen says why.
export function SubmitButton({
  busy,
  disabled = false,
  children,
  className = '',
}: {
  busy: boolean;
  disabled?: boolean;
  children: string;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={`main-button gap-2.5 ${disabled ? 'pointer-events-none opacity-50' : ''} ${className}`}
      disabled={busy || disabled}
    >
      {busy && <Spinner />}
      {busy ? 'One moment…' : children}
    </button>
  );
}
