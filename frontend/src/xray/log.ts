import { useSyncExternalStore } from 'react';

// The latest messages between this device and the server, for the X-ray (XRay.tsx). They are only kept in the memory of the
// page, and nothing is here that the browser has not received or sent anyway.

export type Channel = '' | '/flags' | '/trivia' | '/shuffleboard' | '/knockout' | '/last-card' | '/fifty-two' | '/holdem' | '/practice' | '/daily';
export interface Message { id: number; at: number; channel: Channel; out: boolean; name: string; data: unknown }

const KEPT = 300;
let messages: readonly Message[] = [];
let count = 0;
const listeners = new Set<() => void>();

export function record(channel: Channel, out: boolean, name: string, data: unknown) {
  messages = [...messages.slice(1 - KEPT), { id: ++count, at: Date.now(), channel, out, name, data }];
  listeners.forEach(tell => tell());
}

export const clearMessages = () => { messages = []; listeners.forEach(tell => tell()); };

export const useMessages = () => useSyncExternalStore(tell => { listeners.add(tell); return () => { listeners.delete(tell); }; }, () => messages);

// ---------- Where is the answer? ----------
interface Secret {
  opens: string[]; field: string; thing: (data: Record<string, unknown>) => string; what: string;
  // When a message of this name tells the whole state of the game: does it open something that the one before it had not?
  opened?: (data: Record<string, unknown>, before: Record<string, unknown>) => boolean;
}

// Which message opens a question or a round, and the field that tells the answer
const SECRETS: Partial<Record<Channel, Secret>> = {
  '/trivia': { opens: ['tv:question'], field: 'solution', thing: d => `Question ${Number(d.index) + 1}`, what: 'The answer' },
  '/flags': { opens: ['fq:question'], field: 'correctOption', thing: d => `Question ${Number(d.index) + 1}`, what: 'The answer' },
  '/knockout': {
    opens: ['ko:room', 'ko:state'], field: 'hands', what: 'What they picked',
    thing: d => `Round ${(d.cup as { round?: number } | undefined)?.round ?? ''}`,
    opened: (d, before) => d.phase === 'pick' && before.phase !== 'pick',
  },
  '/last-card': {
    opens: ['lc:room', 'lc:state'], field: 'hands', what: 'What the others hold',
    thing: d => `Round ${(d.game as { round?: number } | null | undefined)?.round ?? ''}`,
    opened: (d, before) => d.phase === 'deal' && before.phase !== 'deal',
  },
  '/fifty-two': {
    opens: ['ft:room', 'ft:state'], field: 'open', what: 'What the others hold',
    thing: d => `Deal ${(d.game as { deal?: number } | null | undefined)?.deal ?? ''}`,
    opened: (d, before) => d.phase === 'deal' && before.phase !== 'deal',
  },
  '/holdem': {
    opens: ['he:room', 'he:state'], field: 'open', what: 'What the others hold',
    thing: d => `Hand ${(d.game as { hand?: number } | null | undefined)?.hand ?? ''}`,
    opened: (d, before) => d.phase === 'deal' && before.phase !== 'deal',
  },
  '': { opens: ['round:start'], field: 'results', thing: d => `Round ${Number(d.roundNumber)}`, what: 'What the others picked' },
};
export const secretField = (channel: Channel) => SECRETS[channel]?.field ?? (channel === '/practice' ? 'hand' : null);

export function hasField(data: unknown, field: string): boolean {
  if (typeof data !== 'object' || data === null) return false;
  return Object.entries(data).some(([key, value]) => key === field || hasField(value, field));
}

export interface Verdict { thing: string; what: string; field: string; since: number; brought: Message | null; afterMs: number }

// Goes through everything that has come since the question opened, and looks for the answer
export function findAnswer(list: readonly Message[]): Verdict | null {
  const channel = list.at(-1)?.channel;
  const secret = channel === undefined ? undefined : SECRETS[channel];
  if (!secret) return null;
  const contentOf = (m: Message | undefined) => (m?.data ?? {}) as Record<string, unknown>;
  const opensIt = (m: Message, i: number) => m.channel === channel && !m.out && secret.opens.includes(m.name)
    && (!secret.opened || secret.opened(contentOf(m), contentOf(list.slice(0, i).findLast(b => b.channel === channel && !b.out && secret.opens.includes(b.name)))));
  const opened = list.findLastIndex(opensIt);
  if (opened < 0) return null;
  const since = list.slice(opened).filter(m => m.channel === channel && !m.out);
  const brought = since.find(m => hasField(m.data, secret.field)) ?? null;
  return {
    thing: secret.thing(contentOf(list[opened])), what: secret.what, field: secret.field,
    since: brought ? since.indexOf(brought) : since.length, brought, afterMs: brought ? brought.at - list[opened]!.at : 0,
  };
}

// The seal of the hand that the bowl has locked, in a practice game
export function lockedSeal(list: readonly Message[]): string | null {
  const last = list.findLast(m => m.channel === '/practice' && !m.out);
  const seal = (last?.data as { seal?: unknown } | null)?.seal;
  return typeof seal === 'string' ? seal : null;
}
