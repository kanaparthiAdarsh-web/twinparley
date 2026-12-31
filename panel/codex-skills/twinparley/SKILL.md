---
name: twinparley
description: Claude and Codex as one team. Use when the user says twinparley, team, both agents, debate, ask Claude, or dashboard, asks for Claude or Codex limits, for any job bigger than a small edit, or when tests still fail after three tries. Also for chats that came from Claude.
---

**Dashboard:** call `dashboard` with the full path of the open project and open the address in the
in-app browser, beside the chat. If there is no in-app browser, give the address as a link.

**Both work by default,** on every job bigger than a small edit: split it into pieces that touch different
files, up to 6, give Claude half of them with `team_start`, `parts` and `partner: true`, and do your own pieces at the same
time. Then call `team_status`, fit both together and run the tests. If it cannot be split, do it alone and say so.
Only if `main` in `.duo/settings.json` is `claude` or `codex`, work alone unless the user asks for a team. If the
tests still fail after three tries, give one part with `partner: true`, and say what fails and what you tried.

**Research:** read `research.gemini/INDEX.md` first if it exists. For new research use the skill `research-team`.

**After a used-up limit:** call `team_status` first; Claude may have finished your last request.

**Big jobs, or when asked for a debate or plan:** for a big job, call `team_start` with the whole `goal` and `plan: true`. Both agents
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
