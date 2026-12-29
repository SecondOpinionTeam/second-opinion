'use client';

import { type PilotPricing, pilotPricingSchema } from '@second-opinion/contracts/consultations';
import { Dialog } from '@second-opinion/ui/dialog';
import Image from 'next/image';
import { useEffect, useState } from 'react';

export function Header() {
  const [info, setInfo] = useState<'expert' | 'signin' | null>(null);
  return (
    <header className="masthead">
      <div className="frame bar">
        <a className="brand" href="/">
          <Image src="/icons/mark.svg" width={38} height={38} alt="" unoptimized />
          Second Opinion
        </a>
        <nav aria-label="Main">
          <a href="#how-it-works" className="how-link">
            How it works
          </a>
          <button type="button" onClick={() => setInfo('expert')}>
            For experts
          </button>
          <button type="button" className="sign-in" onClick={() => setInfo('signin')}>
            Sign in
          </button>
        </nav>
      </div>
      {info && (
        <Dialog
          title={info === 'expert' ? 'For laptop experts' : 'Sign in'}
          onClose={() => setInfo(null)}
        >
          {info === 'expert' ? (
            <>
              <p>
                Help shoppers assess a laptop in a short voice or video call. Experts give
                independent advice and do not earn seller commissions.
              </p>
              <p>
                Applications will open during the pilot. You’ll need proof of your experience and a
                phone that can receive alerts.
              </p>
            </>
          ) : (
            <p>
              Sign-in and live calls aren’t available yet. You can prepare your questions now
              without creating an account.
            </p>
          )}
        </Dialog>
      )}
    </header>
  );
}

const topics = {
  Price:
    'What would be a fair price for this model in its current condition? Are any upgrades or fees already included?',
  Specs:
    'Will this processor, memory and storage handle my everyday work? What upgrades might I need?',
  Condition:
    'How can I check the battery, display and keyboard here in the shop? What should the warranty cover?',
};

function QuestionPrep() {
  const [topic, setTopic] = useState<keyof typeof topics>('Price');
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const question = topics[topic];

  return (
    <>
      <fieldset>
        <legend>What do you want to check?</legend>
        <div className="options">
          {Object.keys(topics).map((name) => (
            <label key={name}>
              <input
                type="radio"
                name="topic"
                checked={topic === name}
                onChange={() => {
                  setTopic(name as keyof typeof topics);
                  setCopy('idle');
                }}
              />
              <span className="topic">{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <blockquote aria-live="polite">{question}</blockquote>
      <button
        type="button"
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(question);
            setCopy('done');
          } catch {
            setCopy('failed');
          }
        }}
      >
        Copy question
      </button>
      <p role="status" className="hint">
        {copy === 'failed' && 'Select the question above to copy it manually.'}
        {copy === 'done' && 'Copied to your clipboard.'}
        {copy === 'idle' && 'Live calls are coming soon. Nothing here is sent to an expert.'}
      </p>
    </>
  );
}

export function Offer() {
  const [price, setPrice] = useState<PilotPricing | 'loading' | 'error'>('loading');
  const [open, setOpen] = useState(false);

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

  if (price === 'loading')
    return (
      <p className="offer" role="status">
        Checking the pilot offer…
      </p>
    );
  if (price === 'error') {
    return (
      <div className="offer">
        <p role="alert">We couldn’t confirm the offer.</p>
        <button type="button" className="retry" onClick={() => setPrice('loading')}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="offer" role="status">
        <span className="price">
          Planned price <s>Rs. {(price.referenceMinor / 100).toLocaleString('en-PK')}</s>
        </span>
        <strong>Free during pilot</strong>
      </div>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        Prepare my question
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 12h16m-7-7 7 7-7 7" />
        </svg>
      </button>
      <p className="hint">Live calls coming soon. No payment required.</p>
      {open && (
        <Dialog title="Prepare your question" onClose={() => setOpen(false)}>
          <QuestionPrep />
        </Dialog>
      )}
    </>
  );
}
