import type { Metadata } from 'next';
import { NotOpenYet } from '../not-open-yet';

export const metadata: Metadata = { title: 'Become an expert' };

// Replaced in #9.
export default function Apply() {
  return <NotOpenYet title="Expert applications aren’t open yet" />;
}
