---
name: verify
description: Verify Spoonworld by playing the production build in a headless browser. Sprinkle ingredients, check the ecology, saves, undo, import, phone layout and offline play. Use before shipping a change to the game, UI, storage or service worker; skip for docs-only or test-only changes.
---

# Verify Spoonworld

`check:ci` in `AGENTS.md` covers the suites. This plays the built game. No secrets are needed.

## Launch

Run from the repo root. All blocks share one shell; a new shell needs this block again, without the build.

```sh
ROOT=$PWD; EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d)}; PORT=${VERIFY_PORT:-4198}; URL=http://127.0.0.1:$PORT
pnpm install --frozen-lockfile && pnpm build && git rev-parse HEAD > $EVIDENCE/commit
app() { cd $ROOT && exec node_modules/.bin/vite preview --host 127.0.0.1 --port $PORT --strictPort; }
app > $EVIDENCE/app.log 2>&1 & APP=$!
curl -s -o /dev/null -w '%{http_code}\n' --retry 20 --retry-delay 1 --retry-connrefused $URL/
pw() { (cd $EVIDENCE && $ROOT/node_modules/.bin/playwright cli -s=spoonworld-$PORT "$@"); }
state() { pw --raw eval '() => { const w = window.spoonworld.snapshot(); return w.doses + " " + w.discovered }'; }
pw open $URL/ | head -1; pw --raw run-code "async page => { await page.getByText('Offline ready').waitFor(); return 'offline ready' }"
```

Ready means `200` and `offline ready`, then a passing doctor. Always test a build: the dev server has no service worker. The browser session starts empty and holds the only save, so there is nothing to seed. If the browser is missing, run `pnpm exec playwright install chromium`.

The test suites use port 4188, so they can run at the same time. Two checkouts can run side by side with different `VERIFY_PORT` values. Two runs in one checkout cannot: they share the build output.

## Doctor

Read-only. Run it before you drive, and again when something looks wrong.

```sh
kill -0 $APP && [ "$(lsof -nP -tiTCP:$PORT -sTCP:LISTEN)" = "$APP" ] && echo "port $PORT is ours"
[ "$(cat $EVIDENCE/commit)" = "$(git rev-parse HEAD)" ] && echo "built from HEAD"; git status --short -- src public index.html
curl -s $URL/ | cmp - .cloudflare/output/v1/workers/default/assets/index.html && echo "serving this build"
```

Expect all three lines and no changed files. Rebuild if there are any.

## Drive

Follow the [feature map](features/README.md). Run every feature your change can reach, then try to break your own change.

`window.spoonworld.snapshot()` returns the live world. It is large, so read single fields. Pause first, or the ecology changes under your checks. `state` prints the dose count and the field notes found.

```sh
pw console warning
```

Expect `Errors: 0, Warnings: 0`. The console covers the current page, so check it before a reload too.

## Evidence

Screenshots, exports, page snapshots and `app.log` go to `$EVIDENCE`, outside the repo. Capture the action and the state after a reload. Open every screenshot.

## Clean up

```sh
pw close; kill $APP; wait $APP 2>/dev/null
lsof -nP -iTCP:$PORT -sTCP:LISTEN || echo "port $PORT is free"
ls -d $EVIDENCE && git status --short
```

Stop only this process. Keep `$EVIDENCE`. `git status` must show only your own changes.

## Report

Give each feature you ran, `state` before and after, console errors and the paths in `$EVIDENCE`. If the build or launch failed, quote the error. Say what was not covered: other browsers, real phones, sound and the live site.
