import { Suspense } from 'react';
import { Applications } from '../../../features/admin/applications';

// Has no title of its own, so it looks like any wrong address to people who aren't admins.
export default function ApplicationsPage() {
  return (
    <Suspense>
      <Applications />
    </Suspense>
  );
}
