# The experiment: does a second agent help?

This test came before the plugin. It compares one agent, one agent plus a review, and a debate on small
coding tasks. Result: one agent passed all five tasks, so a second one had nothing to improve. The figures
are in [the design](design.md#proof-results-so-far).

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
