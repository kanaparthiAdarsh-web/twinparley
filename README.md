# twinparley

Two AI agents, Claude and Codex, that work on the same problem, question each other, and
stop when they agree. This repo currently holds the **proof**: a test of whether two agents
really do better than one, before the full product is built.

## The test

Codex (`gpt-6.2-sol`) always writes the code. Claude (`claude-sonnet-5-6`) only reads.

| Way | What happens |
|---|---|
| `alone` | Codex does the task, then checks and fixes its own work |
| `review` | Codex does the task, Claude checks it, Codex fixes real problems |
| `debate` | Both plan separately, debate up to 3 rounds, then as `review` |

There are five coding tasks. Each has success tests the agents are not given.

## Run it

You need Node 22 or newer, Git, and both Claude Code and Codex signed in.

```
npm test                          free, uses fake agents
node proof/preflight.mjs          two tiny calls that check the Codex limits
npm run proof -- csv              one task, all three ways (uses your limits)
npm run proof -- all alone,review every task, chosen ways
npm run report                    compare all saved runs
```

## Safety

- Agents work on a throwaway copy in the temp folder, never on this repo.
- Codex can write only in its own work folder and temp folders. Claude has no write or command tools.
- The finished code is tested with file writes and other programs switched off.
- Each job stops at 14 calls, 400,000 new tokens or 12 minutes. Limits are checked between
  calls, so one call can go past the token limit.
- Codex can read files outside its folder. A run is rejected if it is seen opening the tests.

## Plans

[Design](docs/design.md), [architecture](docs/architecture.md) and
[skill catalogue](docs/skill-catalogue.md) describe the full product.
