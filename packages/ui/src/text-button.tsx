import { Spinner } from './spinner';

// A smaller action that may take a moment. While it works, it can't be pressed again.
export function TextButton({
  busy,
  disabled = false,
  onClick,
  children,
  className = '',
}: {
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`text-link gap-2 ${className}`}
      aria-busy={busy}
      disabled={busy || disabled}
      onClick={onClick}
    >
      {busy && <Spinner className="size-4" />}
      {children}
    </button>
  );
}
