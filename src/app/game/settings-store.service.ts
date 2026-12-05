import { Injectable } from '@angular/core';
import {
  DEFAULT_GAME_CONFIG,
  DEFAULT_PREFERENCES,
  GameConfig,
  Preferences,
  cloneConfig,
  sanitizeConfig,
  sanitizePreferences
} from './game-config';

const CONFIG_KEY = 'donttap.config.v1';
const PREFERENCES_KEY = 'donttap.preferences.v1';

/** Keeps the rules and the device preferences across visits. */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  loadConfig(): GameConfig {
    const saved = this.read(CONFIG_KEY);
    return saved === null ? cloneConfig(DEFAULT_GAME_CONFIG) : sanitizeConfig(saved);
  }

  saveConfig(config: GameConfig): void {
    this.write(CONFIG_KEY, config);
  }

  loadPreferences(): Preferences {
    const saved = this.read(PREFERENCES_KEY);
    return saved === null ? { ...DEFAULT_PREFERENCES } : sanitizePreferences(saved);
  }

  savePreferences(preferences: Preferences): void {
    this.write(PREFERENCES_KEY, preferences);
  }

  // Storage can be unavailable (private mode, blocked cookies) or hold something
  // unreadable. The game must still run, so both directions fail quietly.
  private read(key: string): unknown {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Nothing to do: the setting still applies for this visit.
    }
  }
}
