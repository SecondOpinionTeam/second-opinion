import type { Metadata } from 'next';
import { ExpertHome } from '../../features/experts/expert-home';

export const metadata: Metadata = { title: 'Your expert page' };

export default function ExpertPage() {
  return <ExpertHome />;
}
