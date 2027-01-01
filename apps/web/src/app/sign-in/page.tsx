import type { Metadata } from 'next';
import { NotOpenYet } from '../not-open-yet';

export const metadata: Metadata = { title: 'Sign in' };

// Replaced in #5.
export default function SignIn() {
  return <NotOpenYet title="Sign-in isn’t open yet" />;
}
