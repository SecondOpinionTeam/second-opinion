import Image from 'next/image';
import { Header, Offer } from './pilot';

const steps = [
  {
    title: 'Share the offer',
    detail: 'Have the model, asking price and a photo of the specs handy.',
  },
  {
    title: 'Talk to an expert',
    detail: 'Ask about price, condition or performance on a five-minute voice or video call.',
  },
  {
    title: 'Decide what to do',
    detail: 'Know what to check, what to negotiate and when to walk away.',
  },
];

export default function Home() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" className="frame">
        <section className="hero" aria-labelledby="headline">
          <div className="introduction">
            <p className="eyebrow">
              <svg
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                <circle cx="12" cy="10" r="2.8" />
              </svg>
              Lahore pilot
            </p>
            <h1 id="headline">
              Buying a laptop?
              <br />
              <span>Ask an expert.</span>
            </h1>
            <p className="intro-copy">
              Talk through the price and specs with an independent expert on a five-minute call.
            </p>
            <Offer />
          </div>
          <Image
            className="illustration"
            src="/laptop.svg"
            width={600}
            height={466}
            alt=""
            unoptimized
          />
        </section>
        <section className="steps" id="how-it-works" aria-labelledby="steps-title" tabIndex={-1}>
          <h2 id="steps-title">How it works</h2>
          <ol>
            {steps.map(({ title, detail }, index) => (
              <li key={title}>
                <span aria-hidden="true">{index + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </>
  );
}
