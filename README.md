# twinparley

twinparley lets Claude Code and Codex work together in a Git project. See the
[panel guide](panel/README.md) for setup, team jobs, and token graphs.
The dashboard shows 14 days of team token use. Ask for Compare to measure the
team against a solo run. This uses extra tokens. On one small
two-part job, the team used 53% more tokens than Codex alone (36k and 23k), and both
passed the tests. On a 10-module job it used 130% more
(144k and 62k), and both passed all 35 hidden tests. To save tokens, use one agent.

Claude Code uses `.claude-plugin/marketplace.json` and Codex uses
`.agents/plugins/marketplace.json`. Both point to the same plugin.
Installing from GitHub was tested in both. Start with the setup page, `panel/web/setup.html`.

This repo also holds a separate experiment that tests how two agents work
together on small coding tasks.

## The test

By default, Codex (`gpt-6.2-sol`) writes the code and Claude (`claude-sonnet-5-6`) reviews it.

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

These limits apply to the experiment.

- Agents work on a throwaway copy in the temp folder, never on this repo.
- Codex can write only in its own work folder and temp folders. Claude has no write or command tools.
- The finished code is tested with file writes and other programs switched off.
- Each job stops at 14 calls, 400,000 new tokens or 12 minutes. Limits are checked between
  calls, so one call can go past the token limit.
- Codex can read files outside its folder. A run is rejected if it is seen opening the tests.

## Plans

[Design](docs/design.md), [architecture](docs/architecture.md) and
[skill catalogue](docs/skill-catalogue.md) cover the design, the current code, and the skills.
