import { ErrorText } from '@second-opinion/ui/field';
import { Header, Logo } from '@second-opinion/ui/header';
import { Bone, Skeleton } from '@second-opinion/ui/skeleton';
import { TextButton } from '@second-opinion/ui/text-button';
import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { readProfile } from '../auth/profile';
import { useSignOut } from '../auth/use-sign-out';
import { MenuIcon, PeopleIcon } from './icons';

// Around every admin page: a menu at the side on a laptop, and behind a button on a phone.
export function AdminFrame({ waiting, children }: { waiting: number; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const { signOut, busy, error } = useSignOut();

  useEffect(() => {
    // Only for show, so the menu works without it.
    readProfile()
      .then((profile) => setName(profile.name ?? ''))
      .catch(() => setName(''));
  }, []);

  const pages = (
    <Link
      href="/admin/applications"
      aria-current="page"
      onClick={() => setIsOpen(false)}
      className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-white px-3 font-semibold text-green"
    >
      <PeopleIcon />
      <span className="flex-1">Applications</span>
      {waiting > 0 && (
        <span>
          {waiting}
          <span className="sr-only"> waiting</span>
        </span>
      )}
    </Link>
  );
  const account = (
    <div className="px-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 wrap-anywhere">
          {name && <p className="font-semibold">{name}</p>}
          {name === null && (
            <Skeleton text="Loading your name…">
              <Bone className="my-0.5 h-5 w-24" />
            </Skeleton>
          )}
          <Link href="/account" className="text-link text-small">
            Account
          </Link>
        </div>
        <TextButton busy={busy} onClick={signOut} className="shrink-0 text-small">
          Sign out
        </TextButton>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <div className="lg:hidden">
        <Header>
          <button
            type="button"
            aria-label="Menu"
            aria-expanded={isOpen}
            aria-controls="admin-menu"
            onClick={() => setIsOpen(!isOpen)}
            className="-mr-3 grid size-11 cursor-pointer place-items-center"
          >
            <MenuIcon isOpen={isOpen} />
          </button>
        </Header>
        <nav
          id="admin-menu"
          aria-label="Admin"
          hidden={!isOpen}
          className="mt-3 animate-appear bg-soft px-3 pt-4 pb-3"
        >
          {pages}
          <div className="mt-4">{account}</div>
        </nav>
      </div>
      <nav
        aria-label="Admin"
        className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-soft px-4 pt-6 pb-4 lg:flex"
      >
        <div className="flex px-3 pb-8">
          <Logo />
        </div>
        {pages}
        <div className="mt-auto">{account}</div>
      </nav>
      {children}
    </div>
  );
}
