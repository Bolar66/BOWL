import { useCallback, useState } from 'react';

// The height of an element that is not always there, with its paddings. 0 when it is gone.
export function useOuterHeight<T extends HTMLElement>() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((element: T | null) => {
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => { observer.disconnect(); setHeight(0); };
  }, []);
  return [ref, height] as const;
}
