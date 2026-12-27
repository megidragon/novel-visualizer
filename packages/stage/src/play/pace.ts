/**
 * Trades sharpness for fluency on slow computers. When fewer pixels do not
 * help, something else sets the pace (a slow screen, saving battery) and the
 * picture gets its sharpness back.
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
  private trial: { quality: number; usual: number } | null = null;
  private patience = 0;

  /** Takes in the seconds between two frames. True when the quality changes. */
  lap(seconds: number): boolean {
    if (seconds <= 0) return false;
    // Nobody was looking.
    if (seconds > 1.5) { this.forget(); return false; }
    this.laps.push(seconds);
    this.span += seconds;
    this.patience = Math.max(0, this.patience - seconds);
    if (this.laps.length < 7 || this.span < 1.2) return false;
    const usual = this.laps.toSorted((a, b) => a - b)[this.laps.length >> 1], { trial } = this;
    this.forget();
    if (trial) {
      this.trial = null;
      if (usual <= trial.usual * 0.88) return false;
      this.quality = trial.quality;
      this.patience = 40;
      return true;
    }
    if (usual <= FLUENT || this.quality <= LEAST || this.patience > 0) return false;
    this.trial = { quality: this.quality, usual };
    this.quality = usual > 1 / 14 ? LEAST : Math.max(LEAST, this.quality - 0.17);
    return true;
  }

  private forget(): void {
    this.laps = [];
    this.span = 0;
  }
}
