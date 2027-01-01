import type { Metadata } from 'next';
import { NotOpenYet } from '../not-open-yet';

export const metadata: Metadata = { title: 'Privacy Policy' };

// People agree to this when they join, so the real text must be here before the app is public.
export default function Privacy() {
  return <NotOpenYet title="Our Privacy Policy is being written" />;
}
