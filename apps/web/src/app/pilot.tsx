'use client';

import { type PilotPricing, pilotPricingSchema } from '@second-opinion/contracts/consultations';
import { useEffect, useState } from 'react';
import { callBackend } from '../lib/backend';

export function Offer() {
  const [price, setPrice] = useState<PilotPricing | 'loading' | 'error'>('loading');

  useEffect(() => {
    if (price !== 'loading') return;
    const controller = new AbortController();
    callBackend('/v1/pilot-offer', pilotPricingSchema, { signal: controller.signal })
      .then(setPrice)
      .catch(() => {
        if (!controller.signal.aborted) setPrice('error');
      });
    return () => controller.abort();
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
