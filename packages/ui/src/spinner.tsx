// Turns inside a button while it works. Takes the colour of the button's text.
export function Spinner({ className = 'size-5' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 animate-spin rounded-full border-2 border-current/40 border-t-current ${className}`}
    />
  );
}
