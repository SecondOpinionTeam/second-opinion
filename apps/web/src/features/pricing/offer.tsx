'use client';

import { pilotPricingSchema } from '@second-opinion/contracts/consultations';
import { useEffect, useState } from 'react';
import { callBackend } from '../../lib/backend';

// Says "Free" only after the backend confirms that nothing is due.
export function Offer() {
  const [offer, setOffer] = useState<'loading' | 'free' | 'error'>('loading');

  useEffect(() => {
    if (offer !== 'loading') return;
    const controller = new AbortController();
    // The schema accepts only a price with nothing to pay.
    callBackend('/v1/pilot-offer', pilotPricingSchema, { signal: controller.signal })
      .then(() => setOffer('free'))
      .catch(() => {
        if (!controller.signal.aborted) setOffer('error');
      });
    return () => controller.abort();
  }, [offer]);

  if (offer === 'error') {
    return (
      <div className="flex flex-wrap items-center gap-x-3 text-small">
        <p role="alert">We couldn’t check the price.</p>
        <button type="button" className="text-link" onClick={() => setOffer('loading')}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <p role="status" className="text-small">
      {offer === 'loading' ? (
        'Checking the price…'
      ) : (
        <>
          <strong className="font-semibold">Free.</strong> No card needed.
        </>
      )}
    </p>
  );
}
