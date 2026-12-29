import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Second Opinion',
  description: 'Five-minute calls with laptop experts for shoppers in Lahore.',
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
