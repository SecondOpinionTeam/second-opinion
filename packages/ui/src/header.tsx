import type { ReactNode } from 'react';

export function Logo() {
  return (
    <div className="flex min-h-11 flex-1 items-center gap-2.5 font-semibold">
      <svg width="34" height="30" viewBox="0 0 34 30" aria-hidden="true" className="shrink-0">
        <path
          className="fill-green-light"
          d="M6 0h14a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H9l-6 5v-6a6 6 0 0 1-3-5V6a6 6 0 0 1 6-6z"
        />
        <path
          className="fill-green"
          d="M16 9h12a6 6 0 0 1 6 6v5a6 6 0 0 1-3 5v5l-6-4h-9a6 6 0 0 1-6-6v-5a6 6 0 0 1 6-6z"
        />
      </svg>
      Second Opinion
    </div>
  );
}

// The logo and name on top of every page. Links go inside.
export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="flex items-center gap-x-8 px-6 pt-5 lg:min-h-19 lg:border-b lg:border-line lg:px-14 lg:pt-0">
      <Logo />
      {children}
    </header>
  );
}
