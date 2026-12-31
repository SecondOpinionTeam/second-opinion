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

type Labelled = { label: string; error?: ReactNode };

// A labelled box to type in. Shows its own error, and a star if it is required.
export function Field({
  label,
  error,
  className = '',
  ...input
}: Labelled & ComponentProps<'input'>) {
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

// The same, for longer text.
export function TextArea({
  label,
  error,
  className = '',
  ...input
}: Labelled & ComponentProps<'textarea'>) {
  const id = useId();
  return (
    <div className="mt-5">
      <label htmlFor={id} className="mb-1.5 block text-small font-semibold">
        {label}
        {input.required && <Star />}
      </label>
      <textarea
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-error`}
        className={`text-field block resize-none py-3.5 ${className}`}
        {...input}
      />
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}

// A few options, of which one can be chosen.
export function Choices<Option extends string>({
  label,
  options,
  value,
  error,
  required = false,
  onChoose,
}: Labelled & {
  options: Record<Option, string>;
  value: Option | null;
  required?: boolean;
  onChoose: (option: Option) => void;
}) {
  const id = useId();
  return (
    <div className="mt-5">
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        tabIndex={-1}
        aria-required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-error`}
        className="group min-w-0"
      >
        <p id={`${id}-label`} className="mb-2 text-small font-semibold">
          {label}
          {required && <Star />}
        </p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(options) as Option[]).map((option) => (
            <label
              key={option}
              className="relative flex min-h-11.5 cursor-pointer items-center rounded-[14px] border-[1.5px] border-edge px-4 transition-colors duration-200 group-aria-invalid:border-red has-checked:border-green has-checked:bg-mint has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name={id}
                checked={value === option}
                onChange={() => onChoose(option)}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
              {options[option]}
            </label>
          ))}
        </div>
      </div>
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
