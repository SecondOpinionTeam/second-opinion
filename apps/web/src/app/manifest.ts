import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Second Opinion',
    short_name: 'Second Opinion',
    description: 'Prepare a question about a laptop before you buy it.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#faf9f6',
    background_color: '#faf9f6',
    icons: [192, 512].map((size) => ({
      src: `/icons/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose: 'any',
    })),
  };
}
