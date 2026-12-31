'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { accounts } from './accounts';
import { readProfile } from './profile';
import { myHome, roleKey, useRole } from './role';

// Runs before the page is first shown, so admins and experts never see the shopper's home flash by.
const hideEarly = `try{if(["ADMIN","EXPERT"].includes(localStorage.getItem("${roleKey}")))document.getElementById("shopper-home").hidden=true}catch{}`;

// Around the shopper's home. Admins and experts go on to their own.
export function OwnHome({ children }: { children: ReactNode }) {
  const router = useRouter();
  const role = useRole();
  const isElsewhere = role === 'ADMIN' || role === 'EXPERT';

  useEffect(() => {
    // While the page starts, "isElsewhere" is not known yet, so this looks for itself. Asking the
    // backend at the same time as leaving could change the role halfway.
    if (isElsewhere || myHome() !== '/') return router.replace(myHome());
    // Their role may have changed since the last visit. This remembers the new one.
    accounts()
      .getSession()
      .then(({ data }) => data.session && readProfile())
      .catch(() => {});
  }, [isElsewhere, router]);

  return (
    <>
      <div id="shopper-home" hidden={isElsewhere} suppressHydrationWarning>
        {children}
      </div>
      <script
        // The browser only runs it when the page loads completely. Anything but "text/plain" would
        // make React warn about it the rest of the time.
        type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
        suppressHydrationWarning
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed text
        dangerouslySetInnerHTML={{ __html: hideEarly }}
      />
    </>
  );
}
