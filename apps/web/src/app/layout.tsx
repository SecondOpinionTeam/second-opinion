import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const onest = localFont({
  src: './fonts/onest-latin.woff2',
  weight: '100 900',
  variable: '--font-onest',
});

export const metadata: Metadata = {
  title: { default: 'Second Opinion', template: '%s | Second Opinion' },
  description: 'Five-minute calls with laptop experts.',
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={onest.variable}>
      <body>{children}</body>
    </html>
  );
}
