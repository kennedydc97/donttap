import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { SecondsCountdown } from '../../game/countdown';
import { FeedbackService } from '../../game/feedback.service';
import { GameConfig, Preferences, TRUMP, lettersInPlay, shuffle } from '../../game/game-config';
import { SettingsStore } from '../../game/settings-store.service';
import { SettingsPanelComponent } from '../settings-panel/settings-panel.component';

/**
 * Two touches landing closer together than this count as one tap. It is far below how fast
 * anyone can tap twice on purpose, and stops two fingers arriving together from stopping
 * a letter and removing it in the same instant.
 */
const TAP_GUARD_MS = 80;

/** The "no letters left" screen ignores taps this long, so a tap meant for the game can't dismiss it. */
const FINISH_GUARD_MS = 700;

interface Ripple {
  id: number;
  x: number;
  y: number;
}

@Component({
  selector: 'app-letter-game',
  standalone: true,
  imports: [SettingsPanelComponent],
  templateUrl: './letter-game.component.html',
  styleUrl: './letter-game.component.css'
})
export class LetterGameComponent implements OnInit, OnDestroy {
  private readonly store = inject(SettingsStore);
  private readonly feedback = inject(FeedbackService);
  private readonly zone = inject(NgZone);

  config: GameConfig = this.store.loadConfig();
  preferences: Preferences = this.store.loadPreferences();

  /** Every letter of the round, in the order it is displayed. */
  displayLetters: string[] = [];
  /** Letters still in play. */
  availableLetters: string[] = [];
  removedLetters = new Set<string>();
  currentLetter = '';

  /** True while letters are flashing by (single-letter mode only). */
  isCycling = false;
  /** True from the first tap of a round. */
  hasStarted = false;
  /** True once every letter is gone, until the next round starts. */
  isFinished = false;
  timeouts = 0;

  showDeathMessage = false;
  settingsOpen = false;
  ripples: Ripple[] = [];
  gridColumns = 5;
  /** Text for screen readers; updated on events, not on every letter change. */
  announcement = '';

  /** The clock that matters: runs from the first tap, and costs a letter when it hits zero. */
  readonly countdown = new SecondsCountdown(
    (value) => this.onCountdownTick(value),
    () => this.onCountdownExpired()
  );

  /** The looping count shown before the first tap. Purely visual. */
  readonly cycleCountdown = new SecondsCountdown(
    () => undefined,
    () => this.startCycleCountdown()
  );

  @ViewChild('fill', { static: true }) private fill!: ElementRef<HTMLElement>;
  @ViewChild('settingsButton', { static: true }) private settingsButton!: ElementRef<HTMLButtonElement>;

  @ViewChild('grid') set gridElement(ref: ElementRef<HTMLElement> | undefined) {
    this.gridObserver?.disconnect();
    this.grid = ref?.nativeElement;
    if (this.grid) {
      this.gridObserver ??= new ResizeObserver(() => this.zone.run(() => this.layoutGrid()));
      this.gridObserver.observe(this.grid);
    }
  }

  private grid: HTMLElement | undefined;
  private gridObserver: ResizeObserver | undefined;
  private letterTimer: ReturnType<typeof setInterval> | undefined;
  private deathTimer: ReturnType<typeof setTimeout> | undefined;
  private drain: Animation | undefined;
  private wakeLock: WakeLockSentinel | undefined;
  private paused = false;
  private settingsOpenedByKeyboard = false;
  private lastTapAt = -Infinity;
  private finishedAt = 0;
  private nextRippleId = 0;
  private readonly darkScheme = window.matchMedia('(prefers-color-scheme: dark)');
  private readonly onSchemeChange = () => this.syncThemeColor();

  ngOnInit(): void {
    this.applyPreferences();
    this.darkScheme.addEventListener('change', this.onSchemeChange);
    this.restartGame();
  }

  ngOnDestroy(): void {
    this.stopEverything();
    this.gridObserver?.disconnect();
    this.darkScheme.removeEventListener('change', this.onSchemeChange);
    void this.wakeLock?.release().catch(() => undefined);
  }

  // ---------------------------------------------------------------- view state

  /** A letter is frozen on screen and the clock is running on it. */
  get isLocked(): boolean {
    return this.hasStarted && !this.isCycling && !this.isFinished && !this.config.showAllLetters;
  }

  /** The last seconds of the clock, when the screen turns red. */
  get isUrgent(): boolean {
    if (!this.countdown.active) {
      return false;
    }
    const total = this.countdown.total;
    const threshold = total >= 6 ? 3 : total >= 4 ? 2 : 1;
    return this.countdown.value <= threshold;
  }

  get hint(): string {
    if (this.config.showAllLetters) {
      return this.hasStarted ? 'Tap a letter' : 'Tap a letter to start';
    }
    if (this.isLocked) {
      return 'Tap again to remove it';
    }
    return this.hasStarted ? 'Tap to stop' : 'Tap anywhere to stop';
  }

  get stageLabel(): string {
    if (this.isFinished) {
      return 'No letters left. Play again';
    }
    return this.isLocked ? `Remove ${this.spoken(this.currentLetter)}` : 'Stop the letter';
  }

  get remainingSummary(): string {
    return `${this.availableLetters.length} of ${this.displayLetters.length} left`;
  }

  // --------------------------------------------------------------------- input

  /**
   * Every tap on the game arrives here.
   *
   * It listens for `pointerdown`, not `click`: a click only fires when the finger lifts, is
   * cancelled if the finger drifts, and never fires for a second finger while one is already
   * resting on the screen. `pointerdown` fires the instant any finger lands, on the letter
   * that is showing at that moment.
   */
  onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    event.preventDefault();
    this.handleTap({ x: event.clientX, y: event.clientY }, event.target as Element | null);
  }

  /**
   * On touch screens the browser only counts a touch as "the user interacted" when the finger
   * lifts, and it refuses to start audio before that. So sound and the screen wake lock are
   * (re)requested here too; without it the first tap of a visit would stay silent for good.
   */
  @HostListener('document:pointerup')
  @HostListener('document:touchend')
  onGestureEnd(): void {
    this.feedback.unlock();
    if (this.hasStarted) {
      this.keepScreenAwake();
    }
  }

  /** Cards are real buttons so they can be reached by keyboard; pointer presses are handled above. */
  onCardKeyboardClick(event: MouseEvent, letter: string): void {
    if (event.detail === 0) {
      this.handleTap(undefined, event.currentTarget as Element, letter);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.settingsOpen || event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const onControl = (event.target as Element | null)?.closest('button, a, input, select, textarea');

    if ((event.key === ' ' || event.key === 'Enter') && !onControl) {
      event.preventDefault();
      this.handleTap();
      return;
    }

    // With every letter on screen, typing a letter picks its card.
    if (this.config.showAllLetters && !this.isFinished && event.key.length === 1) {
      const letter = event.key.toUpperCase();
      if (this.availableLetters.includes(letter)) {
        event.preventDefault();
        this.handleTap(undefined, null, letter);
      }
    }
  }

  private handleTap(point?: { x: number; y: number }, target?: Element | null, letter?: string): void {
    if (this.settingsOpen) {
      return;
    }
    const now = performance.now();
    if (now - this.lastTapAt < TAP_GUARD_MS) {
      return;
    }
    this.lastTapAt = now;

    this.feedback.unlock();
    this.keepScreenAwake();
    if (point) {
      this.addRipple(point);
    }

    if (this.isFinished) {
      if (now - this.finishedAt >= FINISH_GUARD_MS) {
        this.restartGame();
      }
      return;
    }

    if (this.config.showAllLetters) {
      const picked = letter ?? target?.closest('[data-letter]')?.getAttribute('data-letter');
      if (picked) {
        this.pickCard(picked);
      }
      return;
    }

    if (this.isCycling) {
      // Freeze on the letter that is showing. The clock starts with the first tap and
      // afterwards is already running.
      this.hasStarted = true;
      this.cycleCountdown.stop();
      this.stopLetterTimer();
      this.isCycling = false;
      if (!this.countdown.active) {
        this.startCountdown();
      }
      this.feedback.play('lock');
      this.announce(`${this.spoken(this.currentLetter)}. ${this.countdown.value} seconds.`);
      return;
    }

    // A letter is frozen: this tap beats the clock. Remove it and move on.
    this.removeLetter(this.currentLetter);
    this.feedback.play('clear');
    if (this.availableLetters.length === 0) {
      this.finish(true);
      return;
    }
    this.startCycling();
    this.startCountdown();
  }

  private pickCard(letter: string): void {
    if (!this.availableLetters.includes(letter)) {
      return;
    }
    this.hasStarted = true;
    this.currentLetter = letter;
    this.removeLetter(letter);
    this.feedback.play('clear');
    this.announce(`${this.spoken(letter)} removed. ${this.remainingSummary}.`);
    if (this.availableLetters.length === 0) {
      this.finish(true);
      return;
    }
    this.startCountdown();
  }

  // ---------------------------------------------------------------- game rules

  restartGame(): void {
    this.stopEverything();

    const letters = lettersInPlay(this.config);
    this.displayLetters =
      this.config.showAllLetters && this.config.randomizeLettersInShowAll ? shuffle(letters) : letters;
    this.availableLetters = [...letters];
    this.removedLetters = new Set();
    this.currentLetter = '';
    this.hasStarted = false;
    this.isFinished = false;
    this.isCycling = false;
    this.timeouts = 0;
    this.showDeathMessage = false;
    this.announcement = '';
    this.layoutGrid();

    if (!this.config.showAllLetters) {
      this.startCycling();
      this.startCycleCountdown();
    }
  }

  private startCycling(): void {
    this.stopLetterTimer();
    this.isCycling = true;
    this.showNextLetter();
    if (!this.paused) {
      this.startLetterTimer();
    }
  }

  private startLetterTimer(): void {
    this.letterTimer = setInterval(() => this.showNextLetter(), this.config.letterChangeIntervalMs);
  }

  private stopLetterTimer(): void {
    clearInterval(this.letterTimer);
    this.letterTimer = undefined;
  }

  /** Picks a random letter, never the one already showing, so every change is visible. */
  private showNextLetter(): void {
    const pool = this.availableLetters;
    if (pool.length === 0) {
      return;
    }
    let next = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && next === this.currentLetter) {
      next = pool[(pool.indexOf(next) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
    }
    this.currentLetter = next;
  }

  private startCycleCountdown(): void {
    if (this.config.cycleCountdownSeconds > 0 && this.isCycling && !this.hasStarted) {
      this.cycleCountdown.start(this.config.cycleCountdownSeconds, this.paused);
    }
  }

  private startCountdown(): void {
    const seconds = this.config.clickTimerSeconds;
    this.countdown.start(seconds, this.paused);
    this.startDrain(seconds * 1000);
  }

  private onCountdownTick(value: number): void {
    if (this.isUrgent) {
      this.feedback.play('tick');
    }
    // Keep the drain in step with the clock if a timer ran late.
    if (this.drain && !this.paused) {
      this.drain.currentTime = (this.countdown.total - value) * 1000;
    }
  }

  /** Time is up: the letter on screen is lost, the message flashes, and play carries on. */
  private onCountdownExpired(): void {
    this.timeouts += 1;
    if (!this.config.showAllLetters) {
      this.removeLetter(this.currentLetter);
    }
    this.flashDeathMessage();
    this.feedback.play('death');
    this.announce(this.config.deathMessage);

    if (this.availableLetters.length === 0) {
      this.finish(false);
      return;
    }
    if (!this.config.showAllLetters) {
      this.startCycling();
    }
    this.startCountdown();
  }

  private removeLetter(letter: string): void {
    const index = this.availableLetters.indexOf(letter);
    if (index > -1) {
      this.availableLetters.splice(index, 1);
      this.removedLetters.add(letter);
    }
  }

  private finish(cleared: boolean): void {
    this.stopLetterTimer();
    this.countdown.stop();
    this.cycleCountdown.stop();
    this.stopDrain();
    this.isCycling = false;
    this.isFinished = true;
    this.finishedAt = performance.now();
    if (cleared) {
      this.feedback.play('finish');
    }
    this.announce('No letters left. Tap to play again.');
  }

  private flashDeathMessage(): void {
    clearTimeout(this.deathTimer);
    const duration = this.config.deathMessageDurationSeconds * 1000;
    this.showDeathMessage = duration > 0 && this.config.deathMessage.length > 0;
    if (this.showDeathMessage) {
      this.deathTimer = setTimeout(() => (this.showDeathMessage = false), duration);
    }
  }

  // ------------------------------------------------------------------ settings

  openSettings(event: MouseEvent): void {
    this.settingsOpenedByKeyboard = event.detail === 0;
    this.settingsOpen = true;
    this.syncPause();
  }

  closeSettings(): void {
    this.settingsOpen = false;
    this.syncPause();
    // Keyboard users go back to where they were. For everyone else nothing keeps focus,
    // so Space and Enter go straight back to playing instead of reopening the sheet.
    if (this.settingsOpenedByKeyboard) {
      this.settingsButton.nativeElement.focus();
    }
  }

  onRestartClick(event: MouseEvent): void {
    this.releasePointerFocus(event);
    this.restartGame();
  }

  applyConfig(config: GameConfig): void {
    this.config = config;
    this.store.saveConfig(config);
    this.closeSettings();
    this.restartGame();
  }

  setPreferences(preferences: Preferences): void {
    this.preferences = preferences;
    this.store.savePreferences(preferences);
    this.applyPreferences();
  }

  toggleSound(event: MouseEvent): void {
    this.releasePointerFocus(event);
    this.setPreferences({ ...this.preferences, sound: !this.preferences.sound });
    this.feedback.unlock();
    this.feedback.play('lock');
  }

  private applyPreferences(): void {
    this.feedback.soundEnabled = this.preferences.sound;
    this.feedback.vibrationEnabled = this.preferences.vibration;

    const root = document.documentElement;
    if (this.preferences.theme === 'auto') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', this.preferences.theme);
    }
    this.syncThemeColor();
  }

  /** Matches the browser chrome to the page background. */
  private syncThemeColor(): void {
    const background = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (background) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
    }
  }

  // ------------------------------------------------------------- pause / wake

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.syncPause();
    if (!document.hidden && this.hasStarted) {
      this.keepScreenAwake();
    }
  }

  /** The game stands still while the settings are open or the tab is in the background. */
  private syncPause(): void {
    const shouldPause = this.settingsOpen || document.hidden;
    if (shouldPause === this.paused) {
      return;
    }
    this.paused = shouldPause;

    if (shouldPause) {
      this.countdown.pause();
      this.cycleCountdown.pause();
      this.stopLetterTimer();
      this.drain?.pause();
      return;
    }
    this.countdown.resume();
    this.cycleCountdown.resume();
    if (this.isCycling) {
      this.startLetterTimer();
    }
    if (this.drain?.playState === 'paused') {
      this.drain.play();
    }
  }

  /** A phone lying on the table must not dim mid-round. Released by the browser when the tab hides. */
  private keepScreenAwake(): void {
    if (!('wakeLock' in navigator) || (this.wakeLock && !this.wakeLock.released)) {
      return;
    }
    navigator.wakeLock
      .request('screen')
      .then((lock) => (this.wakeLock = lock))
      .catch(() => undefined);
  }

  // ------------------------------------------------------------------- visuals

  /** Floods the screen and lets it drain over the length of the clock. */
  private startDrain(durationMs: number): void {
    this.stopDrain();
    const element = this.fill.nativeElement;
    if (typeof element.animate !== 'function') {
      return;
    }
    this.drain = element.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], {
      duration: durationMs,
      easing: 'linear',
      fill: 'forwards'
    });
    if (this.paused) {
      this.drain.pause();
    }
  }

  private stopDrain(): void {
    this.drain?.cancel();
    this.drain = undefined;
  }

  private addRipple(point: { x: number; y: number }): void {
    this.ripples.push({ id: this.nextRippleId++, ...point });
    // Never let a burst of taps pile up nodes if an animation end is missed.
    if (this.ripples.length > 8) {
      this.ripples.shift();
    }
  }

  removeRipple(ripple: Ripple): void {
    this.ripples = this.ripples.filter((r) => r !== ripple);
  }

  /**
   * Chooses the column count that gives the cards the largest tap target the space allows,
   * whatever the screen shape and however many letters are in play.
   */
  private layoutGrid(): void {
    const count = this.displayLetters.length;
    if (!this.grid || count === 0) {
      return;
    }
    const { width, height } = this.grid.getBoundingClientRect();
    if (width === 0 || height === 0) {
      return;
    }
    let best = { columns: 1, size: 0 };
    for (let columns = 1; columns <= count; columns++) {
      const rows = Math.ceil(count / columns);
      const size = Math.min(width / columns, height / rows);
      if (size > best.size) {
        best = { columns, size };
      }
    }
    this.gridColumns = best.columns;
    this.grid.style.setProperty('--cell', `${Math.floor(best.size)}px`);
  }

  // ------------------------------------------------------------------- helpers

  private stopEverything(): void {
    this.stopLetterTimer();
    this.countdown.stop();
    this.cycleCountdown.stop();
    this.stopDrain();
    clearTimeout(this.deathTimer);
    this.deathTimer = undefined;
  }

  /** A button clicked with a mouse or finger should not keep focus and swallow the next Space. */
  private releasePointerFocus(event: MouseEvent): void {
    if (event.detail > 0) {
      (event.currentTarget as HTMLElement | null)?.blur();
    }
  }

  private announce(message: string): void {
    this.announcement = message;
  }

  private spoken(letter: string): string {
    return letter === TRUMP ? 'the trump' : letter;
  }
}
