# Feature map

| Feature | File | Run it when you change |
| --- | --- | --- |
| The bowl | [bowl.md](bowl.md) | the simulation, the renderer, input, undo |
| Saves | [saves.md](saves.md) | storage, import and export, reset |
| Phone and offline | [phone-and-offline.md](phone-and-offline.md) | styles, layout, the service worker |

## Baseline preconditions

- The [Launch](../SKILL.md#launch) block ran in this shell and the doctor passed.
- The browser session belongs to this run. Its save is disposable.
- Each file starts with a fresh bowl, so they can run in any order.

## Proof rules

- Read `state` before and after each action. The picture alone does not prove a dose.
- Reload before you claim that something was saved.
- Prove a refusal twice: the message, and the state that did not change.
- Open the screenshots.
