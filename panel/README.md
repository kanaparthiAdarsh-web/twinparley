# twinparley panel

Shows Claude and Codex side by side: whether each is connected, how much of its 5-hour and
weekly limit is used, the mode and the main agent. Reading the limits makes no model call.

- **Claude Code:** a small panel above the message box. It also shows the figures of Ponytail
  and Token Optimizer if they are installed. In `Customize`, each other plugin can be `figures`,
  `full` or `hidden`. A hidden Ponytail or Token Optimizer comes back by itself when it has an alert. `/twinparley` hides or shows it.
- **Codex:** Codex does not let plugins draw a panel, so the same information is a small page
  for its in-app browser. Say "open the twinparley dashboard". The page is served on this
  computer only, while that Codex session is open.

**Shared memory:** in Git projects, `.duo/combined.md` gets one line after every turn that
changed files: when, which agent, which files, and the first sentence of its answer. A script
writes it, so no agent can forget and it uses no tokens. Both agents are told to read it first.
If both work at the same moment, a change can be credited to the wrong agent.

**Skills on demand:** 1,200 skills in 12 domains, behind two small tools, `find_skill` and
`open_skill`. The skill texts are not in this repository, since many licences do not allow
that. One is downloaded from its author's GitHub page when needed, checked against the exact
version that was indexed, and kept in `~/.twinparley/skills`. 26 with risky wording are held
back until you approve them. The check finds common tricks; it does not prove a skill is safe.
`catalogue/build-index.mjs` rebuilds the index.

**Skills of other plugins:** a skill installed in Claude Code or Codex can be found and used from
both. A plugin's own tools, hooks and panels still work only in the app it was made for.

**Team work:** ask either app to "use both agents" or to "debate" something. Claude and Codex get
separate parts, check each other, and the finished work arrives as ordinary unsaved changes. It
needs a Git project. More in [the design](../docs/architecture.md#the-hub-as-built).

**Your Claude Code chat in Codex:** a short copy appears in Codex under the same folder and grows
after each answer. It stays on this computer until you write in it; then Codex sends it to OpenAI,
like any Codex chat. Switch it off in `Customize`, `chat in Codex`.

**Animation:** thinking, working on files, both working, and a small window when the agents
disagree. It follows real activity.

**Compressing:** in Claude Code, a chat that is at least 50% full is compressed when a turn
finishes, at most once in 30 minutes. `Customize` turns it off. Codex compresses by itself.

**Limits:** if one agent has used up its limit, the panel says the other can carry on. If both
have, it says work stops, and when the first is back.

**Install in Codex:** add this repository as a plugin marketplace, add `twinparley`, then
approve its four hooks when Codex asks (`/hooks`). They read and update the shared memory, and tell the dashboards when Codex is working.

Both use the project's `.duo/` folder. Mode and lead are used when
the agents work as a team. Needs Node.

The Claude and Codex logos belong to Anthropic and OpenAI. This project is not made by either.
