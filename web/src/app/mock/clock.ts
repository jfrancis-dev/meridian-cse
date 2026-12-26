import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

/**
 * The time that is left, in the server's time. It is always worked out again from the phone's clock, never counted down, so
 * sleep costs nothing, and a wrong clock is right again after the next load. A screen lists it in its `providers`.
 */
@Injectable()
export class MockClock {
  /** How far the server's clock is ahead of the phone's. */
  private offset = 0;
  private readonly phone = signal(Date.now());
  /** The deadline in the phone's time. Null before the first load. */
  private readonly end = signal<number | null>(null);
  readonly left = computed(() => (this.end() === null ? null : this.end()! - this.phone()));
  /** Whole minutes, rounded up. */
  readonly minutes = computed(() => Math.max(0, Math.ceil((this.left() ?? 0) / 60_000)));
  /** Runs after each second. */
  onTick = () => {};

  constructor() {
    const timer = setInterval(() => {
      this.phone.set(Date.now());
      this.onTick();
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  sync({ now, deadline }: { now: string; deadline: string }): void {
    this.offset = Date.parse(now) - Date.now();
    this.phone.set(Date.now());
    this.end.set(Date.parse(deadline) - this.offset);
  }

  /** Now, as the server would say it. */
  serverTime(): number {
    return Date.now() + this.offset;
  }
}
