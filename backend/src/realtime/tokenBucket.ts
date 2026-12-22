// Limits the number of socket events (token bucket): the bucket fills at a steady rate, and each accepted
// message uses one token. Normal play does not reach the limit, flooding does.
export class TokenBucket {
  private tokens: number;
  private last = Date.now();

  constructor(private readonly burst: number, private readonly perSecond: number) {
    this.tokens = burst;
  }

  // Adds the tokens gained over time and tells whether one is available (does not use it)
  hasToken(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    return this.tokens >= 1;
  }

  // Nobody has used it for a while, so it can be forgotten
  isFull(): boolean {
    this.hasToken();
    return this.tokens >= this.burst;
  }

  consume() {
    this.tokens -= 1;
  }

  take(): boolean {
    if (!this.hasToken()) return false;
    this.consume();
    return true;
  }
}
