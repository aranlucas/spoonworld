---
name: verify
description: Verify Spoonworld by playing the production build in a headless browser. Sprinkle ingredients, check the ecology, saves, undo, import and offline play. Use before shipping a change to the game, UI, storage or service worker; skip for docs-only or test-only changes.
---

# Verify Spoonworld

`check:ci` in `AGENTS.md` covers the suites. This plays the built game. No secrets are needed.

## Launch

Port 4188 must be free; the test suites use it too.

```sh
OUT=$(mktemp -d); echo $OUT
pnpm install --frozen-lockfile && pnpm build
node_modules/.bin/vite preview --host 127.0.0.1 --port 4188 --strictPort > $OUT/app.log 2>&1 & echo $! > $OUT/app.pid
curl -s -o /dev/null -w '%{http_code}\n' --retry 20 --retry-delay 1 --retry-connrefused http://127.0.0.1:4188/
pw() { (cd $OUT && npx -y @playwright/cli@latest -s=spoonworld "$@"); }
pw open http://127.0.0.1:4188/
```

Ready when curl prints `200` and `pw find "Offline ready"` matches. Always test a build: the dev server has no service worker. A new shell needs `OUT` and `pw` again; the browser session survives.

## Drive

`window.spoonworld.snapshot()` returns the live world. It is large, so read single fields. Pause first, or the ecology changes under your assertions.

```sh
state() { pw --raw eval '() => { const w = window.spoonworld.snapshot(); return w.doses + " " + w.discovered }'; }
# Sprinkle: "1 grove", then "2 grove,glow"
pw --raw click '#pause'
pw --raw click '#sprinkle' && state
pw --raw click '[data-ingredient="sugar"]' && pw --raw click '#sprinkle' && state
# Reload keeps "2 grove,glow"; undo goes back to "1 grove"
pw --raw reload && pw --raw click '#pause' && state
pw --raw click '#undo' && state
# A bad import: "not a valid Spoonworld save", state unchanged
echo '{"hello":42}' > $OUT/broken.json
pw --raw click '#import' && pw --raw upload broken.json
pw --raw eval '() => document.querySelector("#toast").textContent' && state
# Offline: the game still loads and still counts a dose
pw network-state-set offline && pw --raw reload
pw --raw click '#pause' && pw --raw click '#sprinkle' && state
pw network-state-set online
# Phone: true means no sideways scroll
pw screenshot --full-page --filename=desktop.png
pw resize 390 844
pw --raw eval '() => document.documentElement.scrollWidth <= innerWidth'
pw screenshot --full-page --filename=phone.png
pw console warning
```

Open both screenshots: the bowl must show an island with sproutlings.

Then try to break your change:

- Press on the bowl, drag off it and release; right-click the bowl. Neither may add a dose.
- Play from the keyboard: focus `#world-view`, move with arrows, **Enter** sprinkles, **1**–**7** pick, **Z** undoes.
- Corrupt the save. The game rewrites it on unload, so leave first: `pw goto http://127.0.0.1:4188/manifest.webmanifest`, `pw localstorage-set spoonworld.save.v1 bad`, then `pw goto http://127.0.0.1:4188/`. Expect a fresh, playable bowl and "The previous save could not be read".
- Reset, or change the seed (`#seed-open`), then undo. The old world must come back exactly.
- Export, reset, then import the file from `$OUT/.playwright-cli/`. Doses and field notes must match.

## Clean up

```sh
pw close; kill $(cat $OUT/app.pid)
```

## Report

Give each step you ran, the `state` before and after, console errors, and the screenshot paths in `$OUT`. If the build or launch failed, quote the error from `$OUT/app.log`.
