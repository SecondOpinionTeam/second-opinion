'use client';

import Link from 'next/link';
import { useSession } from './accounts';

export function AccountLink() {
  const session = useSession();
  const signedIn = session !== 'loading' && session !== null;
  return (
    // Hidden for the first moment, so signed-in people don't see "Sign in" flash by.
    <Link
      href={signedIn ? '/account' : '/sign-in'}
      className={`text-link ${session === 'loading' ? 'invisible' : ''}`}
    >
      {signedIn ? 'Account' : 'Sign in'}
    </Link>
  );
}
