import type { Metadata } from 'next';
import { NotOpenYet } from '../not-open-yet';

export const metadata: Metadata = { title: 'Expert terms' };

// Experts agree to this when they apply, so the real text (#54) must be here before we accept any.
export default function ExpertTerms() {
  return <NotOpenYet title="Our expert terms are being written" />;
}
