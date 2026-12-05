import { Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';

/** A number field with large − / + buttons. Hold a button to keep stepping. */
@Component({
  selector: 'app-stepper',
  standalone: true,
  template: `
    <div class="stepper">
      <button
        type="button"
        class="step"
        [disabled]="value <= min"
        [attr.aria-label]="'Decrease ' + label"
        (pointerdown)="startHold(-1, $event)"
        (pointerup)="endHold()"
        (pointerleave)="endHold()"
        (pointercancel)="endHold()"
        (click)="onKeyboardClick(-1, $event)"
      >
        −
      </button>
      <label class="field">
        <input
          type="number"
          inputmode="decimal"
          [id]="inputId"
          [value]="value"
          [min]="min"
          [max]="max"
          [step]="step"
          [attr.aria-label]="label"
          (change)="commit($event)"
        />
        <span class="unit">{{ unit }}</span>
      </label>
      <button
        type="button"
        class="step"
        [disabled]="value >= max"
        [attr.aria-label]="'Increase ' + label"
        (pointerdown)="startHold(1, $event)"
        (pointerup)="endHold()"
        (pointerleave)="endHold()"
        (pointercancel)="endHold()"
        (click)="onKeyboardClick(1, $event)"
      >
        +
      </button>
    </div>
  `,
  styleUrl: './stepper.component.css'
})
export class StepperComponent implements OnDestroy {
  @Input() value = 0;
  @Input() min = 0;
  @Input() max = 100;
  @Input() step = 1;
  @Input() unit = '';
  @Input() label = '';
  @Input() inputId = '';
  @Output() valueChange = new EventEmitter<number>();

  private holdDelay: ReturnType<typeof setTimeout> | undefined;
  private holdRepeat: ReturnType<typeof setInterval> | undefined;

  ngOnDestroy(): void {
    this.endHold();
  }

  startHold(direction: 1 | -1, event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    this.endHold();
    this.nudge(direction);
    this.holdDelay = setTimeout(() => {
      this.holdRepeat = setInterval(() => this.nudge(direction), 60);
    }, 400);
  }

  endHold(): void {
    clearTimeout(this.holdDelay);
    clearInterval(this.holdRepeat);
    this.holdDelay = undefined;
    this.holdRepeat = undefined;
  }

  /** Pointer presses are handled on pointerdown; this only serves Enter / Space. */
  onKeyboardClick(direction: 1 | -1, event: MouseEvent): void {
    if (event.detail === 0) {
      this.nudge(direction);
    }
  }

  commit(event: Event): void {
    const input = event.target as HTMLInputElement;
    const typed = Number(input.value);
    this.set(Number.isFinite(typed) && input.value.trim() !== '' ? typed : this.value);
    // Show the clamped value even when it equals the previous one and Angular skips the update.
    input.value = String(this.value);
  }

  private nudge(direction: 1 | -1): void {
    this.set(this.value + direction * this.step);
    if (this.value <= this.min || this.value >= this.max) {
      this.endHold();
    }
  }

  private set(next: number): void {
    const snapped = Math.round(next / this.step) * this.step;
    const clamped = Math.min(this.max, Math.max(this.min, snapped));
    // Trim float noise from fractional steps (0.1 + 0.2 and friends).
    const clean = Number(clamped.toFixed(4));
    if (clean !== this.value) {
      this.value = clean;
      this.valueChange.emit(clean);
    }
  }
}
