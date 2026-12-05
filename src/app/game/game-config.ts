/** The rules of a round. Everything here can be changed from the settings sheet. */
export interface GameConfig {
  letters: string[];
  /** Time between letter changes while cycling (milliseconds). */
  letterChangeIntervalMs: number;
  /** Countdown that runs once the game has started (seconds). */
  clickTimerSeconds: number;
  /** Visual countdown shown while cycling before the first tap (seconds, 0 = off). */
  cycleCountdownSeconds: number;
  /** Show the letter tracker in single-letter mode. */
  showRemovedLetters: boolean;
  /** Show every letter as a tappable card instead of cycling one letter. */
  showAllLetters: boolean;
  /** Add "?" (the trump) to the letters. */
  addTrump: boolean;
  /** Shuffle the cards in "show all letters" mode. */
  randomizeLettersInShowAll: boolean;
  /** Message flashed when the countdown runs out. */
  deathMessage: string;
  /** How long the message stays up (seconds, 0 = never shown). */
  deathMessageDurationSeconds: number;
}

/** Per-device preferences. Presets never touch these. */
export interface Preferences {
  sound: boolean;
  vibration: boolean;
  theme: ThemeChoice;
}

export type ThemeChoice = 'auto' | 'light' | 'dark';

export interface GamePreset {
  name: string;
  description: string;
  config: GameConfig;
}

export const TRUMP = '?';

export const LIMITS = {
  letterChangeIntervalMs: { min: 10, max: 5000, step: 10 },
  clickTimerSeconds: { min: 1, max: 60, step: 1 },
  cycleCountdownSeconds: { min: 0, max: 60, step: 1 },
  deathMessageDurationSeconds: { min: 0, max: 10, step: 0.5 },
  deathMessageLength: 40
} as const;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const DEFAULT_GAME_CONFIG: GameConfig = {
  letters: ALPHABET.split(''),
  letterChangeIntervalMs: 500,
  clickTimerSeconds: 7,
  cycleCountdownSeconds: 5,
  showRemovedLetters: true,
  showAllLetters: false,
  addTrump: true,
  randomizeLettersInShowAll: false,
  deathMessage: 'YOU DIED',
  deathMessageDurationSeconds: 2
};

export const DEFAULT_PREFERENCES: Preferences = {
  sound: true,
  vibration: true,
  theme: 'auto'
};

// Each preset spells out its own timing and trump setting, so changing the defaults
// above never silently changes a preset.
export const GAME_PRESETS: GamePreset[] = [
  {
    name: 'Brazilian',
    description: 'The default game without H, K, Q, X, Y and Z.',
    config: {
      ...DEFAULT_GAME_CONFIG,
      letters: 'ABCDEFGIJLMNOPRSTUVW'.split('')
    }
  },
  {
    name: 'Party',
    description: 'Fast swaps, short timer, high energy.',
    config: {
      ...DEFAULT_GAME_CONFIG,
      letterChangeIntervalMs: 200,
      clickTimerSeconds: 3,
      cycleCountdownSeconds: 0,
      showRemovedLetters: false,
      addTrump: true,
      deathMessage: 'PARTY OVER',
      deathMessageDurationSeconds: 1.5
    }
  },
  {
    name: 'Focus',
    description: 'Fewer letters, ultra-fast reactions.',
    config: {
      ...DEFAULT_GAME_CONFIG,
      letters: 'ABCDEFGHIJKLMN'.split(''),
      letterChangeIntervalMs: 140,
      clickTimerSeconds: 2,
      cycleCountdownSeconds: 0,
      addTrump: false,
      deathMessage: 'TOO SLOW',
      deathMessageDurationSeconds: 1.5
    }
  },
  {
    name: 'Classroom',
    description: 'All letters visible for group play.',
    config: {
      ...DEFAULT_GAME_CONFIG,
      letterChangeIntervalMs: 300,
      clickTimerSeconds: 10,
      cycleCountdownSeconds: 0,
      showAllLetters: true,
      addTrump: false,
      deathMessage: 'TRY AGAIN'
    }
  },
  {
    name: 'Elimination',
    description: 'Steady pace, rising pressure.',
    config: {
      ...DEFAULT_GAME_CONFIG,
      letterChangeIntervalMs: 280,
      clickTimerSeconds: 4,
      addTrump: false,
      deathMessage: 'ELIMINATED'
    }
  }
];

export function cloneConfig(config: GameConfig): GameConfig {
  return { ...config, letters: [...config.letters] };
}

/** Uppercases, keeps letters and digits only, drops duplicates. */
export function parseLetters(input: string): string[] {
  const seen = new Set<string>();
  for (const char of Array.from(input.toUpperCase())) {
    if (/[\p{L}\p{N}]/u.test(char)) {
      seen.add(char);
    }
  }
  return [...seen];
}

/** The letters actually in play: the configured ones plus the trump, if enabled. */
export function lettersInPlay(config: GameConfig): string[] {
  const letters = [...config.letters];
  if (config.addTrump && !letters.includes(TRUMP)) {
    letters.push(TRUMP);
  }
  return letters;
}

function clamp(value: unknown, range: { min: number; max: number }, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(range.max, Math.max(range.min, n));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Turns anything (a saved blob, form values) into a config the game can run safely. */
export function sanitizeConfig(raw: unknown): GameConfig {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof GameConfig, unknown>>;
  const d = DEFAULT_GAME_CONFIG;

  const rawLetters = Array.isArray(source.letters) ? source.letters.join('') : String(source.letters ?? '');
  const letters = parseLetters(rawLetters);
  const deathMessage = typeof source.deathMessage === 'string' ? source.deathMessage.trim() : d.deathMessage;

  return {
    letters: letters.length > 0 ? letters : [...d.letters],
    letterChangeIntervalMs: Math.round(
      clamp(source.letterChangeIntervalMs, LIMITS.letterChangeIntervalMs, d.letterChangeIntervalMs)
    ),
    clickTimerSeconds: Math.round(clamp(source.clickTimerSeconds, LIMITS.clickTimerSeconds, d.clickTimerSeconds)),
    cycleCountdownSeconds: Math.round(
      clamp(source.cycleCountdownSeconds, LIMITS.cycleCountdownSeconds, d.cycleCountdownSeconds)
    ),
    showRemovedLetters: bool(source.showRemovedLetters, d.showRemovedLetters),
    showAllLetters: bool(source.showAllLetters, d.showAllLetters),
    addTrump: bool(source.addTrump, d.addTrump),
    randomizeLettersInShowAll: bool(source.randomizeLettersInShowAll, d.randomizeLettersInShowAll),
    deathMessage: deathMessage.slice(0, LIMITS.deathMessageLength),
    deathMessageDurationSeconds: clamp(
      source.deathMessageDurationSeconds,
      LIMITS.deathMessageDurationSeconds,
      d.deathMessageDurationSeconds
    )
  };
}

export function sanitizePreferences(raw: unknown): Preferences {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Preferences, unknown>>;
  const theme = source.theme;
  return {
    sound: bool(source.sound, DEFAULT_PREFERENCES.sound),
    vibration: bool(source.vibration, DEFAULT_PREFERENCES.vibration),
    theme: theme === 'light' || theme === 'dark' ? theme : 'auto'
  };
}

export function configsEqual(a: GameConfig, b: GameConfig): boolean {
  return (
    a.letters.join('') === b.letters.join('') &&
    a.letterChangeIntervalMs === b.letterChangeIntervalMs &&
    a.clickTimerSeconds === b.clickTimerSeconds &&
    a.cycleCountdownSeconds === b.cycleCountdownSeconds &&
    a.showRemovedLetters === b.showRemovedLetters &&
    a.showAllLetters === b.showAllLetters &&
    a.addTrump === b.addTrump &&
    a.randomizeLettersInShowAll === b.randomizeLettersInShowAll &&
    a.deathMessage === b.deathMessage &&
    a.deathMessageDurationSeconds === b.deathMessageDurationSeconds
  );
}

export function shuffle<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
