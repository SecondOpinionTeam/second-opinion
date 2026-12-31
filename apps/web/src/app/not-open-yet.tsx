import { Header } from '@second-opinion/ui/header';
import Link from 'next/link';

// Stands in for a feature until its own ticket builds the real page.
export function NotOpenYet({ title }: { title: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-10 pb-7 lg:pt-20">
        <h1 className="text-balance text-title font-semibold">{title}</h1>
        <p className="mt-2 mb-7">Please check back later.</p>
        <Link href="/" className="main-button">
          Go to home
        </Link>
      </main>
    </div>
  );
}
