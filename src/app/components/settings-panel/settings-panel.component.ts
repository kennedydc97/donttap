import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  ViewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DEFAULT_GAME_CONFIG,
  GAME_PRESETS,
  GameConfig,
  GamePreset,
  LIMITS,
  Preferences,
  ThemeChoice,
  cloneConfig,
  configsEqual,
  parseLetters,
  sanitizeConfig
} from '../../game/game-config';
import { StepperComponent } from '../stepper/stepper.component';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * The settings sheet. Rule changes are edited on a draft and only reach the game on
 * "Save & apply"; device preferences (sound, vibration, theme) take effect immediately.
 */
@Component({
  selector: 'app-settings-panel',
  standalone: true,
  imports: [FormsModule, StepperComponent],
  templateUrl: './settings-panel.component.html',
  styleUrl: './settings-panel.component.css'
})
export class SettingsPanelComponent implements OnInit, AfterViewInit {
  @Input({ required: true }) config!: GameConfig;
  @Input({ required: true }) preferences!: Preferences;

  /** Emits the new rules. Not emitted when nothing changed. */
  @Output() apply = new EventEmitter<GameConfig>();
  @Output() preferencesChange = new EventEmitter<Preferences>();
  @Output() closed = new EventEmitter<void>();

  @ViewChild('panel', { static: true }) private panel!: ElementRef<HTMLElement>;

  readonly presets = GAME_PRESETS;
  readonly limits = LIMITS;
  readonly themes: { value: ThemeChoice; label: string }[] = [
    { value: 'auto', label: 'Auto' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' }
  ];
  readonly buyMeACoffeeUrl = 'https://www.buymeacoffee.com/kennedydc';

  draft: GameConfig = cloneConfig(DEFAULT_GAME_CONFIG);
  lettersText = '';

  ngOnInit(): void {
    this.loadDraft(this.config);
  }

  ngAfterViewInit(): void {
    this.panel.nativeElement.focus();
  }

  get parsedLetters(): string[] {
    return parseLetters(this.lettersText);
  }

  get lettersSummary(): string {
    const count = this.parsedLetters.length;
    if (count === 0) {
      return 'Add at least one letter.';
    }
    const letters = `${count} ${count === 1 ? 'letter' : 'letters'}`;
    return this.draft.addTrump ? `${letters} + the trump` : letters;
  }

  get canSave(): boolean {
    return this.parsedLetters.length > 0;
  }

  /** The draft as the game would receive it. */
  get result(): GameConfig {
    return sanitizeConfig({ ...this.draft, letters: this.parsedLetters });
  }

  get hasChanges(): boolean {
    return this.canSave && !configsEqual(this.result, this.config);
  }

  isActivePreset(preset: GamePreset): boolean {
    return this.canSave && configsEqual(this.result, preset.config);
  }

  usePreset(preset: GamePreset): void {
    this.loadDraft(preset.config);
  }

  resetToDefaults(): void {
    this.loadDraft(DEFAULT_GAME_CONFIG);
  }

  save(): void {
    if (!this.canSave) {
      return;
    }
    if (this.hasChanges) {
      this.apply.emit(this.result);
    } else {
      this.closed.emit();
    }
  }

  close(): void {
    this.closed.emit();
  }

  setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]): void {
    this.preferencesChange.emit({ ...this.preferences, [key]: value });
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.key === 'Tab') {
      this.keepFocusInside(event);
    }
  }

  private loadDraft(config: GameConfig): void {
    this.draft = cloneConfig(config);
    this.lettersText = config.letters.join('');
  }

  private keepFocusInside(event: KeyboardEvent): void {
    const panel = this.panel.nativeElement;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
