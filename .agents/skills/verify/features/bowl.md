# The bowl

The player sprinkles ingredients on patches of a small island and watches it change. New combinations add notes to the field guide, and every step can be undone.

## Sub-features

- Sprinkle with the button, the pointer or the keyboard.
- Discover field notes.
- Undo.

## How to get to it (user POV)

Open the game. Choose an ingredient in the pantry, then tap a patch or press **Add a pinch**.

## Driving it with playwright cli

Preconditions: baseline.

Start with a fresh, paused bowl. It prints `0`.

```sh
fresh() { pw --raw run-code "async page => { await page.goto('$URL/manifest.webmanifest'); await page.evaluate(() => localStorage.clear()); await page.goto('$URL/'); await page.locator('#pause').click(); return 'fresh' }"; }
fresh && state
```

Sprinkle herbs, then sugar. Expect `1 grove`, then `2 grove,glow`.

```sh
pw --raw click '#sprinkle' && state
pw --raw click '[data-ingredient="sugar"]' && pw --raw click '#sprinkle' && state
```

Reload, then undo. Expect `2 grove,glow`, then `1 grove`.

```sh
pw --raw reload && pw --raw click '#pause' && state
pw --raw click '#undo' && state
```

Play from the keyboard. Enter must add one dose, and **Z** must take it back.

```sh
pw --raw run-code "async page => { await page.locator('#world-view').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('2'); await page.keyboard.press('Enter'); return 'pressed' }" && state
pw --raw press z && state
```

Break it: drag off the bowl, then right-click it. Neither may add a dose, so `state` stays the same.

```sh
pw --raw run-code "async page => { const b = await page.locator('canvas').boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, b.y - 60, { steps: 5 }); await page.mouse.up(); await page.mouse.click(x, y, { button: 'right' }); return 'dragged and right-clicked' }" && state
pw screenshot --full-page --filename=desktop.png | sed -n 2p
```

`desktop.png` must show an island with sproutlings inside a whole bowl.

## Gotchas

- The game starts running. After a reload it runs again, so pause again.
- Some notes come from the ecology, not from a dose. An unpaused bowl can find them by itself.
