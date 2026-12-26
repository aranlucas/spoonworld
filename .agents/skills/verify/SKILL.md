---
name: verify
description: Verify Spoonworld by playing the production build in a headless browser. Sprinkle ingredients, check the ecology, saves, undo, import, phone layout and offline play. Use before shipping a change to the game, UI, storage or service worker; skip for docs-only or test-only changes.
---

# Verify Spoonworld

`check:ci` in `AGENTS.md` covers the suites. This plays the built game. No secrets are needed.

## Launch

Run from the repo root. All blocks share one shell; a new shell needs this whole block again. It always builds, so the doctor knows what was built.

```sh
stamp() { printf '%s\n' "$$" "$ROOT" "$RUN" "$EVIDENCE" "$PORTLESS_STATE_DIR" "$PORTLESS_PORT" "$PORTLESS_HTTPS" "$PORTLESS_SYNC_HOSTS" "${APP-}" "${PROXY-}"; }
owned() {
  [ -n "${RUN:-}" ] && [ "$PWD" = "$ROOT" ] && [ "$(cd "$RUN" && pwd -P)" = "$RUN" ] &&
    [ -n "${EVIDENCE:-}" ] && [ "$(cd "$EVIDENCE" && pwd -P)" = "$EVIDENCE" ] &&
    [ -s "$RUN/.verify-run" ] && [ ! -L "$RUN/.verify-run" ] && [ ! -L "$RUN/portless" ] &&
    stamp | cmp -s - "$RUN/.verify-run"
}
prepare_run() {
  ROOT=$PWD RUN= APP=none PROXY=none
  EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d "${TMPDIR:-/tmp}/verify.XXXXXXXXXX")} && [ -n "$EVIDENCE" ] && mkdir -p "$EVIDENCE" &&
    EVIDENCE=$(cd "$EVIDENCE" && pwd -P) &&
    PORTLESS_PORT=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})') && [ -n "$PORTLESS_PORT" ] &&
    RUN=$(mktemp -d "${TMPDIR:-/tmp}/verify.XXXXXXXXXX") && [ -n "$RUN" ] && RUN=$(cd "$RUN" && pwd -P) || return 1
  export PORTLESS_PORT PORTLESS_STATE_DIR="$RUN/portless" PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0
  stamp > "$RUN/.verify-run" && echo "evidence: $EVIDENCE"
}
portless() { "$ROOT/node_modules/.bin/portless" "$@"; }
proxy() { exec "$ROOT/node_modules/.bin/portless" proxy start --foreground -p "$PORTLESS_PORT"; }
gone() { node -e 'try { process.kill(+process.argv[1],0); process.exit(1) } catch(e) { process.exit(e.code==="ESRCH"?0:1) }' "$1"; }
inspection_ok() {
  local rows files
  rows=$(ps -p "$$" -o pid=,ppid=) && [ "$(echo "$rows" | awk 'NF==2 && $2 ~ /^[0-9]+$/ {print $1}')" = "$$" ] &&
    files=$(lsof -a -p "$$" -d cwd -Fpn) && [ "$files" = "$(printf 'p%s\nfcwd\nn%s' "$$" "$(pwd -P)")" ]
}
child() {
  local rows files
  rows=$(ps -p "$1" -o pid=,ppid=) && [ "$(echo "$rows" | awk 'NF==2 {print $1,$2}')" = "$1 $$" ] &&
    files=$(lsof -a -p "$1" -d 0 -Fpn) && [ "$files" = "$(printf 'p%s\nf0\nn%s' "$1" "$RUN/.verify-run")" ]
}
inspect() { [ "$1" = none ] || gone "$1" || child "$1"; }
proxy_ok() {
  owned && [ "$(cat "$PORTLESS_STATE_DIR/proxy.pid" 2>/dev/null)" = "$PROXY" ] &&
    portless doctor > "$EVIDENCE/portless.txt" && grep -Fq "PID file points to the responding proxy process: $PROXY" "$EVIDENCE/portless.txt"
}
start_proxy() {
  owned && [ "$PROXY" = none ] || return 1
  proxy < "$RUN/.verify-run" > "$EVIDENCE/proxy.log" 2>&1 & PROXY=$!
  stamp > "$RUN/.verify-run" || return 1
  for attempt in {1..50}; do proxy_ok && touch "$RUN/ready" && return 0; sleep 0.2; done
  return 1
}
sources() { git -C "$ROOT" ls-files -co --exclude-standard -z -- ':!.agents' ':!.claude' ':!e2e' ':!journeys' ':!test'; }
fingerprint() { (cd "$ROOT" && sources | xargs -0 shasum 2>&1); }
changed_since_build() { (cd "$ROOT" && sources | xargs -0 sh -c 'find "$@" -newer "$0"' "$EVIDENCE/sources" 2>&1); }
output() { (cd "$ROOT/.cloudflare/output" && find . -type f -print0 | sort -z | xargs -0 shasum); }
app() { cd "$ROOT" && exec node_modules/.bin/portless run --no-worktree --name verify.spoonworld node_modules/.bin/vite preview --strictPort; }
pw() { owned || return 1; if [ "$1" = open ]; then touch "$RUN/browser" || return 1; fi; (cd "$EVIDENCE" && "$ROOT/node_modules/.bin/playwright" cli "-s=spoonworld-${RUN##*.}" "$@"); }
state() { pw --raw eval '() => { const w = window.spoonworld.snapshot(); return w.doses + " " + w.discovered }'; }
launch() {
  prepare_run && fingerprint > "$EVIDENCE/sources" && HUSKY=0 pnpm install --frozen-lockfile && pnpm build && output > "$EVIDENCE/build" && start_proxy || return 1
  app < "$RUN/.verify-run" > "$EVIDENCE/app.log" 2>&1 & APP=$!
  stamp > "$RUN/.verify-run" || return 1
  URL=$(portless get verify.spoonworld --no-worktree) || return 1
  echo "$URL"
  curl -sf -m 10 -o /dev/null -w '%{http_code}\n' --retry 40 --retry-delay 1 --retry-all-errors "$URL/" || return 1
  pw open "$URL/" | head -1; pw --raw run-code "async page => { await page.getByText('Offline ready').waitFor(); return 'offline ready' }"
}
launch
```

Ready means `200` and `offline ready`, then a passing doctor. Always test a build: the dev server has no service worker. The browser session starts empty and holds the only save, so there is nothing to seed. If the browser is missing, run `pnpm exec playwright install chromium`.

The server runs behind its own [portless](https://www.npmjs.com/package/portless) proxy, on free ports and with its state in `$RUN`. Keep all four `PORTLESS_` settings: without them the run would use your own proxy. Never run `portless clean`, `trust`, `service` or `hosts`.

Two checkouts can run side by side. Two runs in one checkout cannot, and neither can a test suite that builds: they share the build output.

## Doctor

Read-only. Require exit code zero. Run it before you drive, and again when something looks wrong.

```sh
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; return 1; fi; }
doctor() (
  set -o pipefail
  owned && inspection_ok && child "$APP" && child "$PROXY" || return 1
  check 'proxy is ours' 'proxy_ok' &&
  check 'route is ours' 'portless list --json | jq -e --argjson pid "$APP" ".routes | any(.pid == \$pid)" > /dev/null' &&
  check 'built from these sources' '[ -s "$EVIDENCE/build" ] && [ "$(fingerprint)" = "$(cat "$EVIDENCE/sources")" ] && [ -z "$(changed_since_build)" ]' &&
  check 'serving this build' '[ "$(output)" = "$(cat "$EVIDENCE/build")" ] && curl -sf -m 10 "$URL/" | cmp -s - "$ROOT/.cloudflare/output/v1/workers/default/assets/index.html"'
)
doctor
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

Use the launch shell, even after a failed start. Each wrapper inherits the run marker on stdin. If inspection fails, keep the run and evidence and investigate before retrying.

```sh
stop_one() {
  [ "$1" = none ] || gone "$1" || {
    owned && inspection_ok && child "$1" && kill "$1" || return 1
    for attempt in {1..80}; do gone "$1" && return 0; sleep 0.1; done
    return 1
  }
}
clean_up() {
  owned && inspection_ok && inspect "$APP" && inspect "$PROXY" || return 1
  [ ! -L "$PORTLESS_STATE_DIR/proxy.pid" ] || return 1
  if [ -e "$PORTLESS_STATE_DIR/proxy.pid" ] || [ -f "$RUN/ready" ]; then
    proxy_ok && routes=$(portless list --json) &&
      printf '%s\n' "$routes" | jq -e --args '.routes | type == "array" and all(.[]; (.pid | tostring) as $p | $ARGS.positional | index($p) != null)' "$APP" >/dev/null || return 1
  fi
  if [ -f "$RUN/browser" ]; then pw close || return 1; fi
  stop_one "$APP" || return 1
  if [ "$PROXY" != none ]; then
    routes=$(portless list --json) && printf '%s\n' "$routes" | jq -e '.routes == []' >/dev/null || return 1
    echo "routes left: 0"
    stop_one "$PROXY" || return 1
  fi
  owned && inspection_ok && inspect "$APP" && inspect "$PROXY" && rm -rf "${RUN:?}" && ls -d "$EVIDENCE" && git status --short
}
clean_up
```

Expect `routes left: 0`. Stop only this process and this proxy. Keep `$EVIDENCE`. `git status` must show only your own changes.

## Report

Give each feature you ran, `state` before and after, console errors and the paths in `$EVIDENCE`. If the build or launch failed, quote the error. Say what was not covered: other browsers, real phones, sound and the live site.
