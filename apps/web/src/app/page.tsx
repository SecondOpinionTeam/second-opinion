import { Disclosure } from '@second-opinion/ui/disclosure';
import { Offer } from './pilot';

export default function Home() {
  return (
    <main>
      <h1>Second Opinion</h1>
      <p>Five-minute calls with laptop experts for shoppers in Lahore.</p>
      <Offer />
      <Disclosure label="Sign in">Sign-in and live calls aren’t available yet.</Disclosure>
      <Disclosure label="For experts">Expert applications aren’t open yet.</Disclosure>
    </main>
  );
}
