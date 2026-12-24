import { lazy, type ComponentType } from 'react';
import MissingPage from './MissingPage';

// A page that is loaded when it is opened. Without a connection it may be missing from the device.
export const lazyPage = (load: () => Promise<{ default: ComponentType }>) => lazy(() => load().catch((err: unknown) => {
  if (navigator.onLine) throw err;
  return { default: MissingPage };
}));
