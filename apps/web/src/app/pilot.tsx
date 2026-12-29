'use client';

import { type PilotPricing, pilotPricingSchema } from '@second-opinion/contracts/consultations';
import { useEffect, useState } from 'react';

export function Offer() {
  const [price, setPrice] = useState<PilotPricing | 'loading' | 'error'>('loading');

  useEffect(() => {
    if (price !== 'loading') return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let active = true;
    async function load() {
      try {
        const response = await fetch('/v1/pilot-offer', {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Offer unavailable');
        const offer = pilotPricingSchema.parse(await response.json());
        if (active) setPrice(offer);
      } catch {
        if (active) setPrice('error');
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [price]);

  if (price === 'loading') return <p role="status">Checking the offer…</p>;
  if (price === 'error') {
    return (
      <div>
        <p role="alert">We couldn’t confirm the offer.</p>
        <button
          type="button"
          className="cursor-pointer py-2 underline"
          onClick={() => setPrice('loading')}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div role="status">
      <p>
        Planned price <s>Rs. {(price.referenceMinor / 100).toLocaleString('en-PK')}</s>
      </p>
      <p>
        <strong>Free for now</strong>
      </p>
    </div>
  );
}
