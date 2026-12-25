import { Injectable, signal } from '@angular/core';
import { storage } from '../../storage';

export type Sound = 'tick' | 'correct' | 'missed' | 'cracked' | 'medium' | 'big';

/** One note: its pitch in Hz, when it starts and how long it lasts in seconds, and how loud it is. */
type Note = [pitch: number, at: number, length: number, peak: number];

/** The pitch of a note of the C major scale. 1 is C5, and 8 is C6. */
function scale(step: number): number {
  const semitones = [0, 2, 4, 5, 7, 9, 11][(step - 1) % 7]! + 12 * Math.floor((step - 1) / 7);
  return 523.25 * 2 ** (semitones / 12);
}

const notes: Record<Sound, (step: number) => Note[]> = {
  tick: () => [[1100, 0, 0.03, 0.05]],
  correct: (step) => [[scale(step), 0, 0.12, 0.1], [scale(step + 2), 0.09, 0.22, 0.1]],
  missed: () => [[196, 0, 0.25, 0.1]],
  cracked: () => [[98, 0, 0.16, 0.2], [scale(1), 0.16, 0.14, 0.1], [scale(5), 0.27, 0.3, 0.1]],
  medium: (step) => [[scale(step), 0, 0.12, 0.1], [scale(step + 2), 0.09, 0.14, 0.1], [scale(step + 4), 0.19, 0.35, 0.1]],
  big: () => [
    [scale(1), 0, 0.2, 0.1], [scale(3), 0.15, 0.2, 0.1], [scale(5), 0.3, 0.2, 0.1], [scale(8), 0.45, 0.65, 0.1],
  ],
};
/** In milliseconds: on, off, on. iPhone has no vibration. */
const vibrations: Partial<Record<Sound, number | number[]>> = {
  tick: 10, missed: 30, cracked: [20, 40, 20], medium: [20, 40, 20], big: [30, 50, 30, 50, 60],
};

/** Her sounds and vibration, with one switch for both. Nothing here throws: without sound, everything else still works. */
@Injectable({ providedIn: 'root' })
export class Sounds {
  /** On, unless she turned it off. */
  private readonly state = signal(storage.get('sounds') !== 'off');
  readonly on = this.state.asReadonly();
  private context: AudioContext | null = null;
  /** The last tick that was scheduled while the sound was stopped. */
  private waiting: OscillatorNode | null = null;

  constructor() {
    // The first one in a browser takes 150 ms and more. Inside a tap, the option would show as pressed only after that.
    setTimeout(() => {
      if (this.on()) this.prepare();
    });
  }

  private prepare(): void {
    try {
      this.context ??= new AudioContext();
    } catch {
      // This browser has no sound, or refuses it.
    }
  }

  /** Call this inside each tap: iPhone allows sound only from there, and stops it when she leaves the app. */
  wake(): void {
    if (!this.on()) return;
    this.prepare();
    try {
      if (this.context && this.context.state !== 'running') this.context.resume().catch(() => {});
    } catch {
      // Stay silent.
    }
  }

  play(sound: Sound, step = 1): void {
    if (!this.on()) return;
    try {
      const vibration = vibrations[sound];
      if (vibration) navigator.vibrate?.(vibration);
    } catch {
      // The sound may still work.
    }
    try {
      if (!this.context) return;
      if (this.context.state === 'running') this.waiting = null;
      else {
        // The tap that ticks has just started the sound. Any other sound would play much later.
        if (sound !== 'tick') return;
        this.waiting?.stop(); // or all the waiting ticks would play together
      }
      for (const note of notes[sound](step)) {
        const oscillator = playNote(this.context, note);
        if (this.context.state !== 'running') this.waiting = oscillator;
      }
    } catch {
      // Stay silent.
    }
  }

  /** Call this inside a tap. Turning it on ticks once. */
  toggle(): void {
    this.state.update((on) => !on);
    storage.set('sounds', this.on() ? 'on' : 'off'); // if it is refused, the choice lasts until a refresh
    this.wake();
    this.play('tick');
  }
}

function playNote(context: AudioContext, [pitch, at, length, peak]: Note): OscillatorNode {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime + at;
  oscillator.type = 'triangle';
  oscillator.frequency.value = pitch;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
  return oscillator;
}
