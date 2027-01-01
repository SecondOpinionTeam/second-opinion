'use client';

import Link from 'next/link';
import { useRole } from '../auth/role';

export function ApplyLink({ className }: { className: string }) {
  return (
    <Link href="/apply" className={`text-link ${className}`}>
      {useRole() === 'APPLICANT' ? 'Your application' : 'Become an expert'}
    </Link>
  );
}
