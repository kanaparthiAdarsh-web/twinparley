# twinparley panel

Shows Claude and Codex side by side: whether each is connected, how much of its 5-hour and
weekly limit is used, the mode and the main agent. Reading the limits makes no model call.

To install in Claude Code in one step, run `/plugin install twinparley --marketplace kanaparthiAdarsh-web/twinparley`.

- **Claude Code:** a small panel above the message box. It also shows the figures of Ponytail
  and Token Optimizer if they are installed. In `Customize`, each other plugin can be `figures`,
  `full` or `hidden`. A hidden Ponytail or Token Optimizer comes back by itself when it has an alert. `/twinparley` hides or shows it.
  In Antigravity it shows only the two logos with their 5-hour and weekly limits, and hides other plugins' panels.
- **Codex:** Codex does not let plugins draw a panel, so the same information is a small page
  for its in-app browser. Say "open the twinparley dashboard". The page is served on this
  computer only, while that Codex session is open.

**Shared memory:** in Git projects, `.duo/combined.md` gets one line after every turn that
changed files: when, which agent, which files, and the first sentence of its answer. A script
writes it, so no agent can forget and it uses no tokens. Both agents are told to read it first.
If both work at the same moment, a change can be credited to the wrong agent.

**Skills on demand:** 1,223 skills in 12 domains, behind two small tools, `find_skill` and
`open_skill`. Apart from the five built-in skills below, the skill texts are not in this
repository, since many licences do not allow that. One is downloaded from its author's GitHub page when needed, checked against the exact
version that was indexed, and kept in `~/.twinparley/skills`. 26 with risky wording are held
back until you approve them. The check finds common tricks; it does not prove a skill is safe.
`catalogue/build-index.mjs` rebuilds the index.

**Karpathy guidelines:** `codex-skills/karpathy-guidelines` is an exact copy, used by both apps. The
app opens it when it writes, reviews or changes code. Team workers run without plugins, so their
instructions carry the same ideas in short. If you already have the original plugin, you will see
the skill twice; remove one.

**Which skill when:** `skill-map/` has one file per section with 62 jobs: when each applies, which skills to use, and what not to
use them for. The script reads it, not the agents. If nothing fits, an agent can search the public skills.sh directory with
`wider: true`. That sends its 2 to 4 search words to skills.sh. Nobody has checked those skills, so one is opened only after your
yes, and never if its text looks risky.

**Autopilot and Human mind:** `codex-skills/autopilot` takes a job from an idea or an example to a checked result, and asks you
once before it builds. `codex-skills/human-mind` covers how people notice, wait, choose and get manipulated.

**Premium UI:** `codex-skills/premium-ui` is our own short design skill, used by both apps when they design, build or
review a screen. It is guidance only: it runs no scripts and downloads nothing.

**Skills of other plugins:** a skill installed in Claude Code or Codex can be found and used from
both. A plugin's own tools, hooks and panels still work only in the app it was made for.

**Both work by default:** for any job bigger than a small edit, the app you type in keeps half of the pieces and
gives the other app the rest. This uses more tokens than one agent; in every measured job a team did. To save
tokens, choose Claude or Codex as main agent on the dashboard: that one then works alone unless you ask.

**Takeover:** if a used-up limit cuts off your request in a normal chat, the other agent finishes it in the
background and writes the result in `.duo/combined.md`. It gets your last messages, without anything that looks
like a key; they go to that agent's company, OpenAI or Anthropic. It never publishes, pays or installs. A stopped Codex chat is noticed within about 3 minutes, and
only while Claude Code is open in that project. Mode `off` turns this off.

**Research:** ask for "research". `codex-skills/research-team` sends both agents to the web, a script opens every
source (from your computer) and looks for the exact words, and the answer stays in `research.gemini/`, which Git
ignores. For a Gemini report you paste the question and copy the result; then say "Gemini is ready" and the
plugin reads your clipboard once.

**Team work:** ask either app to "use both agents" or to "debate" something. Claude and Codex get
separate parts, and the finished work arrives as unstaged changes. For a job to build they first debate
a plan until both agree, split it into phases, and pick a model and up to 5 skills for each. At the end
Codex and Claude both check until both agree, and a short report goes in `.duo/combined.md`. Up to 6 workers run at
the same time. When one is done its chat closes and the next waiting piece starts. In the Claude desktop app its phases are sessions you can watch; Codex's phases are
chats in the Codex app, archived when their part is done. It needs a Git project. More in [the design](../docs/architecture.md#the-hub-as-built).

**Token graphs:** Open **Tokens** on the dashboard or press **Graphs** in the
Claude Code panel. The graph shows new tokens per day for Claude and Codex
over the last 14 days. It uses project job records in `.duo/jobs/`, including
tokens from any solo comparison runs.

**Compare:** Ask for a comparison when starting a team job. The app you typed
in also does the whole job alone, on its normal model, in a separate copy
from the same starting state. Its changes are never joined. This uses extra
tokens. The result shows the percent more or fewer new tokens the team used.
Only pairs where both runs finished count. The dashboard says "Not measured yet" before there is a usable comparison.

**Your Claude Code chat in Codex:** a short copy appears in Codex under the
same folder. It gets new messages and final answers until you continue it in
Codex. Switch it off under `chat in Codex` in `Customize`. Apart from a takeover, it stays on this
computer until you write in it; then Codex sends it to OpenAI, like any Codex chat. The dashboard
compares the short copy with the full chat text. Both sizes use an estimate
of four characters per token.

**Animation:** thinking, working on files, both working, and a small window when the agents
disagree. It follows real activity.

**Compressing:** in Claude Code, a chat that is at least 50% full is compressed when a turn
finishes, at most once in 30 minutes. `Customize` turns it off. Codex compresses by itself.

**Limits:** if one agent has used up its limit, the panel says the other can carry on. If both
have, it says work stops, and when the first is back.

**Setup:** open `panel/web/setup.html` by double-click, or ask for the twinparley setup page to see
live checks. It has prompts to paste into Claude Code and Codex. After installing in Codex, approve the
four plugin scripts with `/hooks`; only you can do that. Installing and removing from GitHub was tested
in both apps on one Windows computer on 2026-12-23. All steps are also in [INSTALL.md](../INSTALL.md).

Both use the project's `.duo/` folder. Mode and lead are used when
the agents work as a team. Needs Node.

The Claude and Codex logos belong to Anthropic and OpenAI; the drawings come from the projects named in [NOTICE.md](NOTICE.md). This project is not made by either.

**Claude Code version:** hiding or shrinking other plugins' rows needs a version newer than 2.1.322; it is in
2.1.354. On 2.1.322 that one choice does nothing.
