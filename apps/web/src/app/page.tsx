import { Disclosure } from '@second-opinion/ui/disclosure';
import { Offer } from './pilot';

export default function Home() {
  return (
    <main className="mx-auto max-w-[40rem] space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold leading-normal">Second Opinion</h1>
      <p>Five-minute calls with laptop experts.</p>
      <Offer />
      <Disclosure label="Sign in">Sign-in and live calls aren’t available yet.</Disclosure>
      <Disclosure label="For experts">Expert applications aren’t open yet.</Disclosure>
    </main>
  );
}
