import type { Metadata } from 'next';
import { Apply } from '../../features/experts/apply';

export const metadata: Metadata = { title: 'Become an expert' };

export default function ApplyPage() {
  return <Apply />;
}
