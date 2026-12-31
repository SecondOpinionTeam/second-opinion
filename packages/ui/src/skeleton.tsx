'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

const corners = { text: 'rounded-lg', box: 'rounded-2xl', circle: 'rounded-full' };

// One grey shape, where a text, a box or a picture is about to appear. Give it a size.
export function Bone({
  shape = 'text',
  className,
}: {
  shape?: keyof typeof corners;
  className: string;
}) {
  return (
    <span className={`block max-w-full animate-pulse bg-line/70 ${corners[shape]} ${className}`} />
  );
}

let last = { endedAt: Number.NEGATIVE_INFINITY, time: 0 };

// Around the grey shapes of a page or a part of it. They appear only after a short moment, so
// something that loads fast doesn't flicker. Screen readers hear the text instead.
export function Skeleton({
  text = 'One moment…',
  className = '',
  children,
}: {
  text?: string;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);

  // Loading often has two parts, such as the sign-in and then the page. The second skeleton goes on
  // where the first one was, instead of disappearing and waiting again.
  useLayoutEffect(() => {
    const animation = box.current?.getAnimations()[0];
    if (!animation) return;
    if (performance.now() - last.endedAt < 50) animation.currentTime = last.time;
    return () => {
      last = { endedAt: performance.now(), time: Number(animation.currentTime ?? 0) };
    };
  }, []);

  return (
    <div ref={box} role="status" className={`animate-appear-late ${className}`}>
      <span className="sr-only">{text}</span>
      {children}
    </div>
  );
}

// A label and its box. The same size as Field.
export function FieldBones({ className = 'h-13' }: { className?: string }) {
  return (
    <div className="mt-5">
      <Bone className="mb-1.5 h-5 w-36" />
      <Bone shape="box" className={`w-full ${className}`} />
    </div>
  );
}

// The place of a whole form, with a way back and a title.
export function FormSkeleton() {
  return (
    <main className="mx-auto w-full max-w-md px-6 pt-3 pb-7 lg:max-w-270 lg:px-8 lg:pt-12">
      <Skeleton>
        <Bone className="my-2.5 h-6 w-16" />
        <Bone className="mt-3 h-8 w-72" />
        <div className="lg:mt-1 lg:grid lg:grid-cols-2 lg:gap-x-18">
          <div>
            <FieldBones />
            <FieldBones />
          </div>
          <div>
            <FieldBones className="h-28 lg:h-35" />
          </div>
        </div>
      </Skeleton>
    </main>
  );
}
