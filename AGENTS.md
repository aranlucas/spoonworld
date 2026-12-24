## Verify: one command

Before handing work back, run what the pre-push hook runs:

```sh
CI=1 E2E_TELEMETRY_DISABLED=1 pnpm run check:ci
```

- Takes about 30 seconds with Chromium installed. Needs `pnpm` on `PATH` and port 4188 free, but no secrets.
- Does not cover deployment, Firefox, WebKit, physical devices, screen-reader use or long sessions. Report those as unchecked.

## Conventions

- **Scripts:** before adding a script file or a script entry that runs one, try a flag of an existing tool, its config, a maintained plugin, a one-line native command, then a test in the existing runner. A custom script is only for repo-specific behavior: its first comment says which native option failed and why, it has a test, and the PR quotes that comment.
- **Libraries:** before hand-writing general-purpose code, use a maintained, typed library, preferring existing dependencies. A PR that adds a dependency says why; a PR that hand-writes covered functionality names the library and why it didn't fit.
- **Tests:** first state the behavior protected, a credible mistake it should catch, and an independently justified expected result. Test contracts, not internals; don't repeat implementation logic in assertions or mocks. Never delete or weaken a failing test to make the suite pass.
