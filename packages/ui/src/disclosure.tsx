import type { ReactNode } from 'react';

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details>
      <summary className="cursor-pointer py-2">{label}</summary>
      <p>{children}</p>
    </details>
  );
}
