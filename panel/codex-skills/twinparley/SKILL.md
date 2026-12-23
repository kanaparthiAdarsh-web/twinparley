---
name: twinparley
description: Claude and Codex as one team. Use when the user says twinparley, team, both agents, debate, ask Claude, or dashboard, asks for Claude or Codex limits, or gives a big job with separate parts. Also for chats that came from Claude.
---

**Dashboard:** call `dashboard` with the full path of the open project and open the address in the
in-app browser, beside the chat. If there is no in-app browser, give the address as a link.

**Team work:** split the job into parts that do not need each other, and call `team_start`. A worker
cannot see this chat, so write everything it needs in `task`. Then call `team_status` until it no
longer says working. For a question or a hard choice, leave out `parts` and both agents debate it.
Do small jobs yourself: every worker opens a new session, which costs tokens.

**After it:** tell the user what works, what was not checked, and what needs them. If the agents
still disagree, show both views and let the user decide. Never approve anything for the user.

**A chat "from Claude"** is a short copy of a Claude Code chat: the user's messages and the final
answers. The files are in the same folder. Read `.duo/combined.md` for decisions and later changes.
