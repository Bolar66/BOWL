// Socket-tapahtumien määrän rajoitus (token bucket): kertymä täyttyy tasaisesti, ja jokainen
// hyväksytty viesti kuluttaa yhden. Tavallinen pelaaminen ei osu rajaan, tulvitus osuu.
export class TokenBucket {
  private tokens: number;
  private last = Date.now();

  constructor(private readonly burst: number, private readonly perSecond: number) {
    this.tokens = burst;
  }

  // Lisää ajan kuluessa kertyneet ja kertoo, onko yksi käytettävissä (ei kuluta)
  hasToken(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    return this.tokens >= 1;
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
