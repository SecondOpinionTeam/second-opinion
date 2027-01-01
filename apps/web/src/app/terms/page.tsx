import type { Metadata } from 'next';
import { NotOpenYet } from '../not-open-yet';

export const metadata: Metadata = { title: 'Terms of Service' };

// People agree to this when they join, so the real text must be here before the app is public.
export default function Terms() {
  return <NotOpenYet title="Our Terms of Service are being written" />;
}
