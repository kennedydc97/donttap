/**
 * A whole-second countdown that can be paused mid-second and picked up where it left off.
 *
 * Ticks are scheduled against absolute timestamps, so a late timer does not push every
 * following tick back with it.
 */
export class SecondsCountdown {
  /** Seconds left, as shown to the player. */
  value = 0;
  active = false;

  private totalSeconds = 0;
  private nextTickAt = 0;
  private pausedWithMsLeft: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly onTick: (value: number) => void,
    private readonly onDone: () => void
  ) {}

  get total(): number {
    return this.totalSeconds;
  }

  get paused(): boolean {
    return this.pausedWithMsLeft !== null;
  }

  /** Starts from `seconds`. Pass `paused` to arm it without letting it run yet. */
  start(seconds: number, paused = false): void {
    this.clearTimer();
    this.totalSeconds = seconds;
    this.value = seconds;
    this.active = true;
    if (paused) {
      this.pausedWithMsLeft = 1000;
    } else {
      this.pausedWithMsLeft = null;
      this.nextTickAt = performance.now() + 1000;
      this.arm();
    }
  }

  stop(): void {
    this.clearTimer();
    this.active = false;
    this.value = 0;
    this.pausedWithMsLeft = null;
  }

  pause(): void {
    if (!this.active || this.paused) {
      return;
    }
    this.clearTimer();
    this.pausedWithMsLeft = Math.max(0, this.nextTickAt - performance.now());
  }

  resume(): void {
    if (!this.active || this.pausedWithMsLeft === null) {
      return;
    }
    this.nextTickAt = performance.now() + this.pausedWithMsLeft;
    this.pausedWithMsLeft = null;
    this.arm();
  }

  private arm(): void {
    const delay = Math.max(0, this.nextTickAt - performance.now());
    this.timer = setTimeout(() => this.tick(), delay);
  }

  private tick(): void {
    this.timer = undefined;
    this.value -= 1;
    if (this.value <= 0) {
      this.value = 0;
      this.active = false;
      this.onDone();
      return;
    }
    this.nextTickAt += 1000;
    this.arm();
    this.onTick(this.value);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
