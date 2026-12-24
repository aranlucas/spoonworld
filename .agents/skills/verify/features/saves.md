# Saves

The bowl is saved in the browser after each change. The player can export it, import it, reset it and change its seed. A bad file or a damaged save must never cost the player a playable bowl.

## Sub-features

- Export and import.
- Refuse a file that is not a save.
- Recover from a damaged save.
- Reset, and undo the reset.

## How to get to it (user POV)

Use **Export** and **Import** under the pantry, and **Reset** under the bowl.

## Driving it with playwright cli

Preconditions: baseline.

Make a bowl with two doses and export it.

```sh
fresh() { pw --raw run-code "async page => { await page.goto('$URL/manifest.webmanifest'); await page.evaluate(() => localStorage.clear()); await page.goto('$URL/'); await page.locator('#pause').click(); return 'fresh' }"; }
fresh && pw --raw click '#sprinkle' && pw --raw click '[data-ingredient="sugar"]' && pw --raw click '#sprinkle' && state
pw --raw run-code "async page => { const wait = page.waitForEvent('download'); await page.locator('#export').click(); await (await wait).saveAs('$EVIDENCE/bowl.json'); return 'exported' }"
```

Reset, and undo the reset. Expect `0`, then `2 grove,glow`. Reset again and import the file. The same state must come back.

```sh
pw --raw click '#reset' && state && pw --raw click '#undo' && state
pw --raw click '#reset' && state
pw --raw click '#import' && pw --raw upload $EVIDENCE/bowl.json; sleep 1; state
```

Undo twice. The first undo removes the import and prints `0`. The second steps back through the history that came with the file and prints `1 grove`.

```sh
pw --raw click '#undo' && state && pw --raw click '#undo' && state
```

Break it: import JSON that is not a save. Expect "not a valid Spoonworld save" and the same state.

```sh
echo '{"hello":42}' > $EVIDENCE/broken.json
pw --raw click '#import' && pw --raw upload $EVIDENCE/broken.json
pw --raw eval '() => document.querySelector("#toast").textContent' && state
```

Break it: damage the save. Expect "The previous save could not be read" and a playable bowl that counts one dose.

```sh
pw --raw goto $URL/manifest.webmanifest && pw localstorage-set spoonworld.save.v1 bad | head -1; pw --raw goto $URL/
pw --raw eval '() => document.querySelector("#toast").textContent'
pw --raw click '#pause' && pw --raw click '#sprinkle' && state
```

## Gotchas

- An export carries its undo history. After an import, undo follows that history, not the one from before.
- The game writes the save when the page closes. Leave the game page before you change storage, or your change is overwritten.
- The file chooser stays open until a file is uploaded. Other commands wait for it.
