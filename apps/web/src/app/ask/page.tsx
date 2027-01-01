import type { Metadata } from 'next';
import { NotOpenYet } from '../not-open-yet';

export const metadata: Metadata = { title: 'Ask an expert' };

// Replaced in #12.
export default function Ask() {
  return <NotOpenYet title="Questions aren’t open yet" />;
}
