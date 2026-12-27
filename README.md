# Spoonworld

[Grow a world](https://spoonworld.lucasarango.space/)

Start with a ceramic bowl and seven pantry ingredients. Sprinkle sea salt on water or mix herbs and sugar, then follow the five field-guide clues to see what grows. The ecology is fictional and runs entirely in your browser.

![A spoon sprinkles salt above a ceramic bowl of tiny trees, lemon crystals and winding streams.](public/cover.jpg)

## Run

Use the Node.js version in `.node-version` and the pnpm version pinned in `package.json` (`corepack enable` provides pnpm).

```sh
pnpm install
pnpm dev
```

`pnpm dev` runs through [Portless](https://github.com/vercel-labs/portless); follow the URL it prints. The first run may ask for administrator access to bind port 443 and trust a local certificate.

The dev server does not install the offline cache. To try offline play, run `pnpm build` and `pnpm preview`, wait for **Offline ready**, then reload without network access. Service workers require localhost or HTTPS.

## Saved worlds

Worlds stay in this browser's local storage. Use **Export** for a portable backup and **Import** to restore it. If saving fails, export before leaving. An unreadable saved world starts a fresh bowl; import a backup to recover it.

Keys **1–7** select ingredients, arrow keys and **Enter** sprinkle on the focused bowl, **Space** pauses, and **Z** undoes.

## Test

```sh
CI=1 E2E_TELEMETRY_DISABLED=1 pnpm run check:ci
```

This needs port 4188 free and downloads a pinned Chromium on first use. On a fresh Linux machine, run `pnpm exec playwright install-deps chromium` once first.

## Deploy

Authenticate with `pnpm exec cf auth login`, then run `pnpm run deploy` to build and upload the static Cloudflare Worker. The content security policy and caching rules live in `public/_headers`.
