import { createElement, lazy, useState, type ComponentType } from 'react';
import MissingPage from './MissingPage';
import { quietly } from './ready';

export interface LazyPage {
  (): React.JSX.Element;
  // Loads the code before the page is opened, so that it opens at once
  prepare: () => void;
}

// A page that is loaded when it is opened, if it has not been prepared. Without a connection it may be missing from the device.
export function lazyPage(load: () => Promise<{ default: ComponentType }>): LazyPage {
  let ready: ComponentType | null = null;
  const fetchPage = () => load().then(page => { ready = page.default; return page; });
  const Later = lazy(() => fetchPage().catch((err: unknown) => {
    if (navigator.onLine) throw err;
    return { default: MissingPage };
  }));
  // A page that is here already is shown without the loading view in between
  function Page() {
    const [Shown] = useState(() => ready ?? Later);
    return createElement(Shown);
  }
  Page.prepare = () => { if (!ready) void quietly(fetchPage); };
  return Page;
}
