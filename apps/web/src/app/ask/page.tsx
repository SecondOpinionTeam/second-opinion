import type { Metadata } from 'next';
import { Ask } from '../../features/ask/ask';

export const metadata: Metadata = { title: 'Ask an expert' };

export default function AskPage() {
  return <Ask />;
}
