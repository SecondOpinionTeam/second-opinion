import { useLayoutEffect, useRef, useState } from 'react';

// Next.js keeps a page in memory after someone leaves it, with everything on it. Use this number
// as a "key" to start fresh each time, so an old step or old details never come back.
export function useVisit(): number {
  const [visit, setVisit] = useState(0);
  const isFirst = useRef(true);
  // Runs each time the page is shown, just before it appears. Any later could wipe what someone
  // has already started typing.
  useLayoutEffect(() => {
    if (isFirst.current) isFirst.current = false;
    else setVisit((count) => count + 1);
  }, []);
  return visit;
}
