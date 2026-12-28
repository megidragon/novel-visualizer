/**
 * Trades sharpness for fluency on slow computers. When fewer pixels do not
 * help, something else sets the pace (a slow screen, saving battery) and the
 * picture gets its sharpness back. So it does when the computer was only busy
 * for a while.
 */

/** Slower than this is noticed. */
const FLUENT = 1 / 38;
const LEAST = 0.5;

export class Pace {
  /** Share of the pixels along each side, from 0.5 to 1. */
  quality = 1;
  /** What the last frames took: the usual one says more than the mean, because building a scene takes long just once. */
  private laps: number[] = [];
  private span = 0;
  private trial: { quality: number; usual: number; up: boolean } | null = null;
  /** Seconds until it is worth trying with fewer pixels again, and with more. */
  private less = 0;
  private more = 0;
  /** The last wait for more. It is longer every time they were too many. */
  private wait = 20;

  /** Takes in the seconds between two frames. True when the quality changes. */
  lap(seconds: number): boolean {
    if (seconds <= 0) return false;
    // Nobody was looking.
    if (seconds > 1.5) { this.forget(); return false; }
    this.laps.push(seconds);
    this.span += seconds;
    this.less = Math.max(0, this.less - seconds);
    this.more = Math.max(0, this.more - seconds);
    if (this.laps.length < 7 || this.span < 1.2) return false;
    const usual = this.laps.toSorted((a, b) => a - b)[this.laps.length >> 1], { trial } = this;
    this.forget();
    if (trial) {
      this.trial = null;
      // Fewer pixels have to be worth it, and more of them have to be free.
      if (trial.up ? usual <= FLUENT : usual <= trial.usual * 0.88) {
        if (!trial.up) this.more = 6;
        return false;
      }
      this.quality = trial.quality;
      if (trial.up) this.more = this.wait = Math.min(600, this.wait * 2);
      else this.less = 40;
      return true;
    }
    const up = usual <= FLUENT;
    if (up ? this.quality === 1 || this.more > 0 : this.quality <= LEAST || this.less > 0) return false;
    this.trial = { quality: this.quality, usual, up };
    this.quality = up ? Math.min(1, this.quality + 0.17) : usual > 1 / 14 ? LEAST : Math.max(LEAST, this.quality - 0.17);
    return true;
  }

  /** Something else in the page has taken the time, so the last frames say nothing about this computer. */
  excuse(): void {
    this.forget();
  }

  private forget(): void {
    this.laps = [];
    this.span = 0;
  }
}
