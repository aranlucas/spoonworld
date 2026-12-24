# Phone and offline

On a phone the bowl is zoomed so that patches are easy to tap. After the first visit the game works without a network.

## Sub-features

- A centred, whole bowl on a small screen.
- Taps that reach the patch under the finger.
- Loading and playing offline.

## How to get to it (user POV)

Open the game on a phone. For offline play, wait for **Offline ready** below the seed.

## Driving it with playwright cli

Preconditions: baseline.

Load at two phone widths. Each must print `off centre: 0`, `scrolls sideways: false`, and `tapped -4,0 and 4,0`: the leftmost and rightmost patches.

```sh
phone() { pw --raw run-code "async page => { await page.setViewportSize({ width: $1, height: 844 }); await page.reload(); await page.locator('#pause').click(); await page.locator('#world-view').scrollIntoViewIfNeeded(); const c = await page.locator('canvas').boundingBox(), v = await page.locator('#world-view').boundingBox(); const tapped = []; for (const x of [288, 672]) { await page.mouse.click(c.x + c.width * x / 960, c.y + c.height * 332 / 640); tapped.push(await page.evaluate(() => { const t = window.spoonworld.selected().target, p = window.spoonworld.snapshot().cells.find(cell => cell.id === t); return p.q + ',' + p.r })) } const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth); return '$1: off centre: ' + Math.round(Math.abs(c.x + c.width / 2 - v.x - v.width / 2)) + ' | scrolls sideways: ' + wide + ' | tapped ' + tapped.join(' and ') }"; }
phone 390 && pw screenshot --full-page --filename=phone.png | sed -n 2p
phone 360
```

`phone.png` must show both rims of the bowl and the caption below it.

Go offline and reload. The game must load and count one more dose.

```sh
state; pw network-state-set offline | sed -n 2p; pw --raw reload
pw --raw click '#pause' && pw --raw click '#sprinkle' && state
pw network-state-set online | sed -n 2p
```

Break it: go offline and open a page that does not exist. It must fail, which proves that the network was really off.

```sh
pw network-state-set offline | sed -n 2p; pw --raw eval '() => fetch("/not-cached", { cache: "no-store" }).then(r => "network is on: " + r.status, () => "network is off")'
pw network-state-set online | sed -n 2p; pw resize 1440 1100 | head -1; pw --raw reload
```

## Gotchas

- A reload keeps the scroll position. `phone` scrolls the bowl into view before it taps.
- The failed fetch logs one console error. The last reload starts a clean console.
- The canvas is wider than its frame on a phone. That is the zoom; only its empty margins are cut off.
- Each `phone` call adds two doses.
