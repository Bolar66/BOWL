import { useEffect } from 'react';

// The name of the page on the browser tab; a screen reader also reads it when the page changes
export function usePageTitle(title: string) {
  useEffect(() => { document.title = `${title} – BOWL`; }, [title]);
}
