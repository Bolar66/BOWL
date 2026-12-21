import { useEffect, useState } from 'react';

// Between the rounds: how soon the next one starts. The numbers are only for the eyes, so that a screen
// reader does not read out every second.
export default function NextRound({ seconds, deciding }: { seconds: number; deciding: boolean }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const id = setInterval(() => setLeft(n => Math.max(0, n - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  return <>{deciding ? 'Ratkaisukierros' : 'Seuraava kierros'} alkaa{left > 0 ? <span aria-hidden="true"> {left} s kuluttua</span> : ' nyt'}</>;
}
