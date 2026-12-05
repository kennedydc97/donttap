import { Injectable } from '@angular/core';

export type Cue = 'lock' | 'clear' | 'tick' | 'death' | 'finish';

interface Note {
  /** Start frequency (Hz). */
  from: number;
  /** End frequency (Hz); the pitch glides there over the note. */
  to?: number;
  /** Delay from the start of the cue (seconds). */
  at?: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
}

const SOUNDS: Record<Cue, Note[]> = {
  lock: [{ from: 520, to: 380, duration: 0.08, type: 'triangle', gain: 0.5 }],
  clear: [
    { from: 660, duration: 0.07, type: 'triangle', gain: 0.4 },
    { from: 990, at: 0.07, duration: 0.1, type: 'triangle', gain: 0.4 }
  ],
  tick: [{ from: 1040, duration: 0.045, type: 'square', gain: 0.12 }],
  death: [{ from: 190, to: 60, duration: 0.5, type: 'sawtooth', gain: 0.32 }],
  finish: [
    { from: 523, duration: 0.11, type: 'triangle', gain: 0.4 },
    { from: 659, at: 0.11, duration: 0.11, type: 'triangle', gain: 0.4 },
    { from: 784, at: 0.22, duration: 0.11, type: 'triangle', gain: 0.4 },
    { from: 1047, at: 0.33, duration: 0.26, type: 'triangle', gain: 0.4 }
  ]
};

const VIBRATIONS: Record<Cue, number | number[]> = {
  lock: 14,
  clear: 10,
  tick: 0,
  death: [70, 50, 160],
  finish: [30, 40, 30, 40, 90]
};

/**
 * Sound and vibration cues. A tap you can hear and feel is one you know was counted,
 * which matters most on phones that give no other confirmation.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  soundEnabled = true;
  vibrationEnabled = true;

  private context: AudioContext | undefined;

  /** Browsers only start audio from inside a user gesture, so call this on every tap. */
  unlock(): void {
    if (!this.soundEnabled) {
      return;
    }
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') {
        void this.context.resume();
      }
    } catch {
      this.context = undefined;
    }
  }

  play(cue: Cue): void {
    this.vibrate(cue);
    this.sound(cue);
  }

  private vibrate(cue: Cue): void {
    const pattern = VIBRATIONS[cue];
    if (!this.vibrationEnabled || pattern === 0 || typeof navigator.vibrate !== 'function') {
      return;
    }
    try {
      navigator.vibrate(pattern);
    } catch {
      // Vibration is a nicety; ignore browsers that refuse it.
    }
  }

  private sound(cue: Cue): void {
    const context = this.context;
    if (!this.soundEnabled || !context || context.state === 'closed') {
      return;
    }
    if (context.state === 'running') {
      this.schedule(context, cue);
      return;
    }
    // Just created or just back from the background: it starts a moment after the tap
    // that woke it. Play the cue then, unless so much time has passed that it would be stale.
    const requestedAt = performance.now();
    context
      .resume()
      .then(() => {
        if (context.state === 'running' && performance.now() - requestedAt < 150) {
          this.schedule(context, cue);
        }
      })
      .catch(() => undefined);
  }

  private schedule(context: AudioContext, cue: Cue): void {
    const now = context.currentTime;
    for (const note of SOUNDS[cue]) {
      const start = now + (note.at ?? 0);
      const end = start + note.duration;
      const peak = note.gain ?? 0.3;

      const oscillator = context.createOscillator();
      oscillator.type = note.type ?? 'sine';
      oscillator.frequency.setValueAtTime(note.from, start);
      if (note.to !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
      }

      // A short attack and an exponential tail keep each note free of clicks.
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  }
}
