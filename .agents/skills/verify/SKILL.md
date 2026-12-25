---
name: verify
description: Verify Spoonworld by playing the production build in a headless browser. Sprinkle ingredients, check the ecology, saves, undo, import, phone layout and offline play. Use before shipping a change to the game, UI, storage or service worker; skip for docs-only or test-only changes.
---

# Verify Spoonworld

`check:ci` in `AGENTS.md` covers the suites. This plays the built game. No secrets are needed.

## Launch

Run from the repo root. All blocks share one shell; a new shell needs this whole block again. It always builds, so the doctor knows what was built.

```sh
ROOT=$PWD; EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d)}; mkdir -p "$EVIDENCE"; RUN=$(mktemp -d) && : > "$RUN/.verify-run" || RUN=
sources() { git -C $ROOT ls-files -co --exclude-standard -z -- ':!.agents' ':!.claude' ':!e2e' ':!journeys' ':!test'; }
fingerprint() { (cd $ROOT && sources | xargs -0 shasum 2>&1); }
changed_since_build() { (cd $ROOT && sources | xargs -0 sh -c 'find "$@" -newer "$0"' $EVIDENCE/sources 2>&1); }
output() { (cd $ROOT/.cloudflare/output && find . -type f -print0 | sort -z | xargs -0 shasum); }
fingerprint > $EVIDENCE/sources; HUSKY=0 pnpm install --frozen-lockfile && pnpm build && output > $EVIDENCE/build || echo "BUILD FAILED: stop here"
export PORTLESS_STATE_DIR=$RUN/portless PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0
export PORTLESS_PORT=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
portless() { $ROOT/node_modules/.bin/portless "$@"; }
app() { cd $ROOT && exec node_modules/.bin/portless run --no-worktree --name verify.spoonworld node_modules/.bin/vite preview --strictPort; }
app > $EVIDENCE/app.log 2>&1 < /dev/null & APP=$!
URL=$(portless get verify.spoonworld --no-worktree); echo $URL
curl -sf -m 10 -o /dev/null -w '%{http_code}\n' --retry 40 --retry-delay 1 --retry-all-errors $URL/
pw() { (cd $EVIDENCE && $ROOT/node_modules/.bin/playwright cli -s=spoonworld-$PORTLESS_PORT "$@"); }
state() { pw --raw eval '() => { const w = window.spoonworld.snapshot(); return w.doses + " " + w.discovered }'; }
pw open $URL/ | head -1; pw --raw run-code "async page => { await page.getByText('Offline ready').waitFor(); return 'offline ready' }"
```

Ready means `200` and `offline ready`, then a passing doctor. Always test a build: the dev server has no service worker. The browser session starts empty and holds the only save, so there is nothing to seed. If the browser is missing, run `pnpm exec playwright install chromium`.

The server runs behind its own [portless](https://www.npmjs.com/package/portless) proxy, on free ports and with its state in `$RUN`. Keep all four `PORTLESS_` settings: without them the run would use your own proxy. Never run `portless clean`, `trust`, `service` or `hosts`.

Two checkouts can run side by side. Two runs in one checkout cannot, and neither can a test suite that builds: they share the build output.

## Doctor

Read-only. Run it before you drive, and again when something looks wrong.

```sh
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; fi; }
check 'proxy is ours' 'portless doctor > $EVIDENCE/portless.txt'
check 'route is ours' 'kill -0 $APP && portless list --json | jq -e --argjson pid $APP ".routes | any(.pid == \$pid)" > /dev/null'
check 'built from these sources' '[ -s $EVIDENCE/build ] && [ "$(fingerprint)" = "$(cat $EVIDENCE/sources)" ] && [ -z "$(changed_since_build)" ]'
check 'serving this build' '[ "$(output)" = "$(cat $EVIDENCE/build)" ] && curl -sf -m 10 $URL/ | cmp -s - $ROOT/.cloudflare/output/v1/workers/default/assets/index.html'
```

Expect four `ok` lines. On any `FAIL`, clean up and launch again.

`built from these sources` compares every file that can reach the build with what `$EVIDENCE/sources` recorded just before it. It fails when a file is changed, added, removed or only newer, also after an edit is undone. `.agents`, `e2e`, `journeys` and `test` do not count.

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
echo "routes left: $(portless list --json | jq '.routes | length')"; [ -s "$PORTLESS_STATE_DIR/proxy.pid" ] && portless proxy stop; [ -f "${RUN:?}/.verify-run" ] && rm -rf "$RUN"
ls -d $EVIDENCE && git status --short
```

Expect `routes left: 0`. Stop only this process and this proxy. Keep `$EVIDENCE`. `git status` must show only your own changes.

## Report

Give each feature you ran, `state` before and after, console errors and the paths in `$EVIDENCE`. If the build or launch failed, quote the error. Say what was not covered: other browsers, real phones, sound and the live site.
