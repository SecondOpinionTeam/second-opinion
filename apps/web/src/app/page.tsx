import { Header } from '@second-opinion/ui/header';
import Image from 'next/image';
import Link from 'next/link';
import { AccountLink } from '../features/auth/account-link';
import { OwnHome } from '../features/auth/own-home';
import { ApplyLink } from '../features/experts/apply-link';
import { Offer } from '../features/pricing/offer';
import picture from './home.svg';

export default function Home() {
  return (
    <OwnHome>
      <div className="flex min-h-dvh flex-col">
        <Header>
          <ApplyLink className="hidden lg:inline-flex" />
          <AccountLink />
        </Header>
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-5 pb-7 lg:max-w-310 lg:flex-row-reverse lg:items-center lg:gap-16 lg:px-8 lg:py-12">
          <Image
            src={picture}
            alt="A shopper shows a laptop and an expert replies"
            loading="eager"
            className="h-auto w-full lg:min-w-0 lg:flex-1"
          />
          <div className="flex flex-1 flex-col lg:max-w-120 lg:flex-none">
            <h1 className="mt-6 text-balance text-title font-semibold lg:mt-0 lg:text-display">
              Get a second opinion before you buy
            </h1>
            <p className="mt-2 lg:mt-4 lg:text-heading/7">
              Show the laptop to an independent expert on a{' '}
              <span className="whitespace-nowrap">five-minute</span> call.
              <span className="hidden lg:inline">
                {' '}
                They tell you what they’d check, and you decide.
              </span>
            </p>
            <div className="mt-auto flex flex-col items-center gap-2 pt-5 lg:mt-7 lg:items-start lg:gap-3.5 lg:pt-0">
              <Link href="/ask" className="main-button lg:w-70">
                Ask an expert
              </Link>
              <Offer />
              <ApplyLink className="lg:hidden" />
            </div>
          </div>
        </main>
      </div>
    </OwnHome>
  );
}
