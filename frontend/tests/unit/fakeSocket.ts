import { act } from '@testing-library/react';

// The listeners have different message types; never accepts them all
type Listener = (payload: never) => void;

// A fake socket: the test sends the server's messages with receive and reads the player's messages from the
// list sent
export class FakeSocket {
  connected = true;
  sent: { event: string; payload: unknown }[] = [];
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

  emit = (event: string, payload?: unknown) => {
    this.sent.push({ event, payload });
    return this;
  };

  receive(event: string, payload?: unknown) {
    act(() => { this.listeners.get(event)?.forEach(listener => listener(payload as never)); });
  }

  listenerCount() {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }
}
