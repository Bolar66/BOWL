// Faults that a browser tells the server about.
// error  = an unexpected error in the code of the page
// behind = the trivia show was clearly behind the other devices
// silent = the connection had died without the device noticing it, and it was made again
export const FAULT_KINDS = ['error', 'behind', 'silent'] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];

export interface FaultReport {
  kind: FaultKind;
  message: string;
  stack: string;
  page: string;
  version: string;
}
