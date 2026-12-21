import { act } from '@testing-library/react';

// Kuuntelijoilla on eri viestityypit; never hyväksyy ne kaikki
type Listener = (payload: never) => void;

// Valesocket: testi lähettää palvelimen viestit receive-funktiolla ja lukee pelaajan viestit sent-listasta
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
