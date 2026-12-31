import { type ComponentProps, type ReactNode, useId } from 'react';

function Star() {
  // Screen readers already say "required".
  return (
    <span aria-hidden="true" className="text-red">
      {' *'}
    </span>
  );
}

// What is wrong, in red, right under the thing it is about.
export function ErrorText({ id, children }: { id?: string; children?: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-small text-red">
      {children && (
        <span className="grid animate-unfold">
          <span className="overflow-hidden pt-1.5">{children}</span>
        </span>
      )}
    </p>
  );
}

// A labelled box to type in. Shows its own error, and a star if it is required.
export function Field({
  label,
  error,
  className = '',
  ...input
}: { label: string; error?: ReactNode } & ComponentProps<'input'>) {
  const id = useId();
  return (
    <div className="mt-5">
      <label htmlFor={id} className="mb-1.5 block text-small font-semibold">
        {label}
        {input.required && <Star />}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-error`}
        className={`text-field ${className}`}
        {...input}
      />
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}

// A box to tick, with its text beside it.
export function Checkbox({
  children,
  error,
  ...input
}: { children: ReactNode; error?: string } & ComponentProps<'input'>) {
  const id = useId();
  return (
    <div className="mt-5">
      <div className="flex gap-3">
        <input
          id={id}
          type="checkbox"
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
          className="size-6 shrink-0 cursor-pointer accent-green aria-invalid:outline-2 aria-invalid:outline-red"
          {...input}
        />
        <label htmlFor={id} className="cursor-pointer">
          {children}
          {input.required && <Star />}
        </label>
      </div>
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}
