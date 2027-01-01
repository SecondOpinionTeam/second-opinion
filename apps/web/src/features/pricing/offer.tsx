'use client';

import { pilotPricingSchema } from '@second-opinion/contracts/consultations';
import { Bone } from '@second-opinion/ui/skeleton';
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
        <>
          <span className="sr-only">Checking the price…</span>
          <span className="block animate-appear-late">
            <Bone className="my-0.5 h-4 w-40" />
          </span>
        </>
      ) : (
        <>
          <strong className="font-semibold">Free.</strong> No card needed.
        </>
      )}
    </p>
  );
}
