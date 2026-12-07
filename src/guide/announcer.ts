/**
 * Latimer's Jar — when the open card speaks up.
 *
 * The visible "Right now" text may change every second, but a screen reader
 * hears only a change of state category (active → torpor, dry → under water),
 * never a number ticking over, and at most once every ten seconds. A change
 * that comes sooner waits its turn; one that reverts before then is dropped.
 */
export const ANNOUNCE_INTERVAL_MS = 10_000;

export class CategoryAnnouncer {
  private key = '';
  private spoken = '';
  private lastAt = Number.NEGATIVE_INFINITY;

  /** A card opened on something new: its state is the baseline, and is not announced. */
  reset(key: string, category: string): void {
    this.key = key;
    this.spoken = category;
  }

  /** The open card's state now. Returns the message to announce, or null. */
  observe(key: string, category: string, message: string, nowMs: number): string | null {
    if (key !== this.key) {
      this.reset(key, category);
      return null;
    }
    if (category === this.spoken || nowMs - this.lastAt < ANNOUNCE_INTERVAL_MS) return null;
    this.spoken = category;
    this.lastAt = nowMs;
    return message;
  }
}
