import { useEffect, useState } from 'react';

// Counts down to a moment, by the clock. Undefined until the first count.
export function useSecondsLeft(until: number): number | undefined {
  const [seconds, setSeconds] = useState<number>();
  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    if (until <= Date.now()) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return seconds;
}
