# DON’T TAP

A minimalist letter-based reaction game you can adapt to your own rules.

Live: https://donttap.app

## How to play

1. Letters flash by. Tap **anywhere on the screen** to stop on one.
2. The screen floods with colour and starts draining — that is the clock.
3. Tap again to remove the letter before the clock runs dry. If it does, you lose the letter and the death message flashes.

The round ends when no letters are left. What a letter *means* is up to you: shout a word, name a film, take a sip.

On a keyboard, `Space` or `Enter` taps. In “show all letters” mode you can also type a letter to pick its card.

## Settings

Open the sliders icon in the top right. Rule changes apply when you press **Save & apply** (which restarts the round); the game is paused while the sheet is open.

- **Presets** — Brazilian (no H, K, Q, X, Y, Z), Party, Focus, Classroom, Elimination. Pick one, then tweak it.
- **Letters** — any letters or digits, plus an optional “?” trump.
- **Timing** — letter change interval, click timer, and the looping cycle countdown shown before the first tap.
- **Display** — one cycling letter, or every letter as a card (optionally shuffled); the removed-letters tracker.
- **When time runs out** — the message and how long it stays.
- **This device** — sound, vibration and light/dark theme. These apply immediately.

Settings are saved in the browser and survive a reload.

## Why taps always register

The whole screen is the tap target, and taps are read on `pointerdown` rather than `click`:

- a `click` only fires when the finger lifts, so the letter could change between touching and releasing;
- a `click` is cancelled if the finger drifts a few pixels;
- a `click` never fires for a second finger while another is resting on the glass.

`pointerdown` fires the instant any finger lands. Touches less than 80 ms apart are treated as one tap, so two fingers arriving together can’t stop a letter and remove it in the same instant. Every counted tap is confirmed with a ripple, a sound and (on Android) a vibration.

## Development

```bash
npm install
npm start        # dev server on http://localhost:4200
npm run build    # production build in dist/donttap
```

Angular 17, no backend. It is a PWA: once loaded it works offline and can be added to the home screen.

```
src/app/game/                     rules, presets, countdown, saved settings, sound + vibration
src/app/components/letter-game/   the game screen and tap handling
src/app/components/settings-panel the settings sheet
src/app/components/stepper/       the − / + number field
```

The display typeface is [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License), bundled in `src/assets/fonts`.

---

If this helped you, consider [buying me a coffee](https://www.buymeacoffee.com/kennedydc) ☕
