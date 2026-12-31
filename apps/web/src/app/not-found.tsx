import { Header } from '@second-opinion/ui/header';
import Link from 'next/link';

// For addresses that don't exist. People who aren't admins see it on admin pages too.
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-10 pb-7 lg:pt-20">
        <h1 className="text-title font-semibold">Page not found</h1>
        <p className="mt-2 mb-7">Check the address, or start again from home.</p>
        <Link href="/" className="main-button">
          Go to home
        </Link>
      </main>
    </div>
  );
}
