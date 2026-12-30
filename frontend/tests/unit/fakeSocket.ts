import { act } from '@testing-library/react';
import { vi } from 'vitest';

// The listeners have different message types; never accepts them all
type Listener = (payload: never) => void;

// A fake socket: the test sends the server's messages with receive and reads the player's messages from the
// list sent
export class FakeSocket {
  connected = true;
  // False when the server itself has closed or refused the connection
  active = true;
  sent: { event: string; payload: unknown }[] = [];
  // How a question to the server is answered. By default it stays silent.
  onAsk: (event: string, answer: (err: Error | null, reply?: unknown) => void) => void = () => {};
  io = { engine: { readyState: 'open', close: vi.fn() } };
  connect = vi.fn();
  disconnect = vi.fn();
  private listeners = new Map<string, Set<Listener>>();

  on = (event: string, listener: Listener) => {
    this.listeners.set(event, (this.listeners.get(event) ?? new Set()).add(listener));
    return this;
  };

  off = (event: string, listener?: Listener) => {
    if (listener) this.listeners.get(event)?.delete(listener);
    else this.listeners.delete(event);
    return this;
  };

  private anyListeners: ((event: string, payload?: unknown) => void)[] = [];
  onAny = (listener: (event: string, payload?: unknown) => void) => { this.anyListeners.push(listener); return this; };
  onAnyOutgoing = () => this;

  emit = (event: string, payload?: unknown) => {
    this.sent.push({ event, payload });
    return this;
  };

  timeout = () => ({ emit: (event: string, answer: (err: Error | null, reply?: unknown) => void) => { this.onAsk(event, answer); } });

  receive(event: string, payload?: unknown) {
    // The library keeps its own events from these
    if (!['connect', 'disconnect', 'connect_error'].includes(event)) this.anyListeners.forEach(listener => listener(event, payload));
    act(() => { this.listeners.get(event)?.forEach(listener => listener(payload as never)); });
  }

  listenerCount() {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }
}
