---
name: twinparley
description: Claude and Codex as one team. Use when the user says twinparley, team, both agents, debate, ask Claude, or dashboard, asks for Claude or Codex limits, or when tests still fail after three tries. Also for chats that came from Claude.
---

**Dashboard:** call `dashboard` with the full path of the open project and open the address in the
in-app browser, beside the chat. If there is no in-app browser, give the address as a link.

**One agent is the default.** Do the work alone, also big jobs: in every measured job a team used more
tokens. Bring in Claude only if the user asks for both agents, a team or a debate, or if the tests still
fail after you tried to fix them three times. Then call `team_start` with one part and `partner: true`,
and say what fails and what you tried.

**Team work, when asked:** for a big job, call `team_start` with the whole `goal` and `plan: true`. Both agents
debate until they agree, split it into phases, pick a model for each, do the work, check it once at
the end, write a report in `.duo/combined.md` and close their sessions. If the parts are already
clear, give `parts` instead. If the user wants something made or changed, both agents must build, so never
give only a `goal`. Workers cannot see this chat, so write all they need. Then call
`team_status` until it no longer says working. Only if the user wants just an answer, give the `goal`
alone: they debate it and build nothing.
Do small jobs yourself: every worker opens a new session, which costs tokens.

**After it:** tell the user what works, what was not checked, and what needs them. If the agents
still disagree, show both views and let the user decide. Never approve anything for the user.

**A chat "from Claude"** is a short copy of a Claude Code chat: the user's messages and the final
answers. The files are in the same folder. Read `.duo/combined.md` for decisions and later changes.
