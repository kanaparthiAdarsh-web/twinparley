# twinparley: architecture

Status: the hub, panel, shared memory, skill finder and chat link are built. Parts not built yet are
listed in [The hub as built](#the-hub-as-built).
What it does and why is in [the design](design.md). The skills are in
[the skill catalogue](skill-catalogue.md). This page explains how the parts fit together. For the short
version, from your sentence to a checked result, read [the master architecture](master.md).

## The whole system

```
   Claude Code            Codex            Terminal         Dashboard
   you type here      or you type here    or type here     or type here
        |                    |                  |                |
        +------- MCP --------+------------------+----------------+
                                   |
                     +-------------v--------------+
                     |            HUB             |
                     |  runs only on your PC      |
                     |                            |
                     |  1 Session   who, what     |
                     |  2 Router    leader, model |
                     |  3 Debate    max 3 rounds  |
                     |  4 Skills    picks one     |
                     |  5 Approvals waits for you |
                     |  6 Meter     counts tokens |
                     +------+--------------+------+
                            |              |
                    +-------v----+   +-----v------+
                    |   CLAUDE   |<->|   CODEX    |
                    | Haiku      |hub| gpt-6-luna |
                    | Sonnet     |   | 6.2-sol    |
                    | Opus       |   | 6.3-astra  |
                    +-------+----+   +-----+------+
                            |              |
                            +--- your -----+
                               project
```

| Part | Its one job |
|---|---|
| Session | Remembers the goal, sections and conversation numbers in `.duo/`, so work can resume |
| Router | Chooses who leads and which model size, using the roles table and tryout scores |
| Debate | Passes only disagreements between the two, then stops at agreement or round 3 |
| Skills | Finds the one skill a section needs and gives it to that agent |
| Approvals | Holds every "your click" action until you press Approve |
| Meter | Records real token use for every call and draws the graphs |

## The hub as built

Tried with real agents on 2026-12-23, always with the same small two-part job. New tokens:

| Way | Tokens |
|---|---|
| Codex alone | 23k and 24k |
| Team, with a check of every part (before 0.7) | 63k |
| Team, with one check at the end (0.7) | 36k |
| Team that also debated its own plan (0.7) | 71k; both agents agreed on one phase after one objection |

A bigger job, a shop back end of 10 modules from a written spec, was built by both at the same time and
scored with 35 tests that neither side saw ([spec and tests](../results/big-job)):

| Way | New tokens | Time | Hidden tests |
|---|---|---|---|
| Codex alone | 62k | about 7.5 minutes | 35 of 35 |
| Team: debated plan, Claude built, Codex checked | 144k (130% more) | under 5 minutes | 35 of 35 |

Both agents agreed on one phase, because the modules depend on each other. So phases running side by side
are not measured on a big job. Codex's check found three faults in Claude's work; Codex alone had made
only one of them, a small one. The builders were different models, so the time says little about teams.

One run each, so these are examples and not averages. So far a team has never used fewer tokens than one
agent. Its use is a second look, and carrying on when one app is out of limit.

| Tool | What it does |
|---|---|
| `team_start` | Runs 1 to 12 parts, at most 6 at once. With `research`, both search the web and a script checks the sources. With `plan`, both agents make the parts themselves. With only a goal, they debate it as a question |
| `team_status` | Waits up to 50 seconds and gives a short report; can also stop or continue a job |

| Mode | What happens |
|---|---|
| off | No team, and chats are not shown in Codex |
| light | One small model works; the tests check it |
| full | Codex and Claude also check everything at the end, until both agree |
| ultra | Both debate the plan first, every part is checked too, and work starts on the normal model |

**A big job, step by step** (`plan: true`):

1. **Debate.** One agent plans. The other explains the plan back in its own words, then agrees or objects.
   They go on until both agree. If they do not after 5 rounds, no work starts and you decide.
2. **Phases.** The agreed plan holds the phases. Those that do not need each other run at the same time.
3. **Model.** The two planners use the top model. Each phase names its size: small, normal or top. Hard work
   gets the top model and easy work the small one. Small models are also told to think less.
4. **Skills.** The plan names 2 to 5 searches per phase. The index suggests skills, and the planner picks the ones
   that fit, up to 5. A worker gets at most 30,000 characters of them. Held skills are never picked.
5. **Final check.** Codex looks at everything, then Claude. What is wrong or missing becomes a new phase, and both
   look again, at most twice. With points still open, the job is not finished and you decide.
6. **Report and close.** A short report goes in `.duo/combined.md` under "Reports": what was agreed, who did
   what, what is left, and the tokens. The newest ten stay there. Then every worker session is closed, and
   Claude's worker chat files are deleted. Codex's workers are chats in the Codex app, archived at the end.

**Sessions you can see:** with `split: true`, the hub stops after the plan and gives the phases back. In the Claude
desktop app, Claude then opens a session for each of its phases and gives the rest to Codex. `check: true` lets both
check all changes since the plan. Chats that nobody typed in are not copied to Codex.

**What keeps tokens low**, and where the idea comes from:

| Idea | From |
|---|---|
| Agents write to each other without filler, but keep every fact, number and "not" | Caveman |
| The smallest change that fully does the part, reusing what exists | Ponytail |
| Test output without passing or repeated lines; no file read twice; model by size; measured results | Token Optimizer |
| Checks at the end, not a second session for every part | measured here: a new session costs about 1,000 to 7,000 new tokens before it does anything |

- **Lead:** Claude or Codex does the writing; with Both, the one with fewer parts now, then the one that got fewer so far, then the one with more limit left.
- **One part only:** the other agent checks that part; there is no separate final check.
- **Both by default:** the app you type in keeps half of the pieces and gives the other half away with `partner`, without
  a second check. With one main agent chosen, it works alone unless you ask, or the tests still fail after three tries.
- **Takeover in a normal chat:** `carry.mjs` reads the end of the chat. Only a real limit message from the last 30 minutes counts,
  and each request is taken over once. It becomes a one-part job for the other agent.
- **Tests fail:** the same agent tries again with a stronger model. The third and last try goes to the other
  agent, if it can work. Work that still
  fails is not joined; it is kept as a patch in the job's folder.
- **Limit used up:** the other agent carries on from the same files. Both used up: the job pauses.
- **Safety:** workers get a copy with unsaved work included. Joining never touches commits, branches or
  staged files, and stops if the same lines changed. Tests run in Codex's sandbox. Nothing is
  committed, pushed or installed.
- **Claude Code chats in Codex:** after each answer, the person's messages and the final answers are added
  to one Codex chat under the same folder. For one long chat this was about 13,000 tokens instead of
  234,000. If the person continues that chat in Codex, it is no longer updated, so nothing is mixed.
  Text that looks like a password or key is removed, but that check cannot catch everything.

- **Compare:** only when you ask. One agent also does the whole job alone from the same start, in a copy
  that is never joined. The result shows how many percent more or fewer new tokens the team used.
  It costs extra. Only jobs that both sides finished are counted.

Not built: tryouts, choosing a skill for a part by itself, token budgets, projects without Git, and
Codex chats shown in Claude Code.

## Setup

One GitHub repo serves both apps: Claude Code reads `.claude-plugin/marketplace.json` and Codex reads
`.agents/plugins/marketplace.json`. Both point to the same plugin in `panel/`.

`panel/web/setup.html` has the steps and the prompts to paste. It opens by double-click, or from the
dashboard with live checks: Node, Git, both sign-ins, both installs, and whether you approved the
Codex scripts. The checks only read; they change nothing.

## Two-way control

- **From Claude Code:** Claude asks the hub, and the hub gives work to Codex.
- **From Codex:** Codex asks the hub, and the hub gives work to Claude.
- **From the dashboard or terminal:** you ask the hub, and it uses both.

The other app does not need to be open, because the hub starts its own session of it. If
both are open, both see the same project and status. The hub does not take over a chat
window that is already open in the other app; it runs a separate session beside it.

Rules that keep this safe:

1. The app you typed in is the **driver**. The other is the **partner**.
2. A partner cannot start another partner, so Claude and Codex never call each other forever.
3. Only one agent may change the same copy of the files at a time. See Skill workers.
4. Neither agent can approve for you, including for the other agent.
5. Stop ends both sides.

## A request from start to finish

1. You type a goal. The hub asks up to 5 questions if something important is unclear.
2. The router splits it, picks leaders, and starts each part on the smallest suitable model.
3. The skill finder suggests skills, and the planner picks up to 5 for each part.
4. Small agents list doubts; a normal model answers; risky parts are debated.
5. The leader works, the partner checks, and the test is run.
6. Two failures move the part up to the top model.
7. Actions that need you appear on the dashboard with the exact command.
8. You get one joint answer in the place where you typed.

## Skills in every domain

The catalogue has 1,223 skills, at least 100 in each of 12 domains: technology, design, frontend,
backend, infrastructure, trading, motion and effects, editing, testing, security, marketing
and sales, automation.

- **No repeats.** If two skills have the same name or nearly the same name, the more-installed
  one stays and the next different skill takes the free place. A skill appears in one domain only.
- **First choice.** 100 hand-picked skills, one per job, are tried before the rest.
- **The map comes first.** 62 common jobs have a settled skill in [skill-map](../panel/skill-map/README.md).
- **How one is chosen otherwise:** match the job, prefer first choice, check it still exists, then
  download that one at a fixed version. Nothing else is loaded.
- **Why not load them all:** the first 100 alone hold about 156,000 words. Twelve domains
  would be far more than an agent can usefully read, and would cost tokens on every job.
- **Before first use** you see the source, licence and any scripts. Popular does not mean
  safe, so an unapproved skill is never used.
- **Codex and Claude:** both read the same skill format. Skills that need a Claude-only
  feature go to Claude; the rest work for either, with a short translation note for Codex.
- **Trading** skills are for research, past-price tests and practice money only.

## Skills on demand

Built, and tried with both agents on 2026-12-23: asked about a slow Postgres query, Claude and
Codex each found and opened the same skill by themselves.

| What sits in every chat | Tokens (measured with Claude Haiku) |
|---|---|
| The first 1,200 skills listed the usual way (estimate from a sample of 100) | about 115,000 |
| twinparley's three tools instead, on 2026-12-23 | 385 |
| The four built-in skills' descriptions and longer tool texts, added since | about 300 (estimate) |
| One search, when needed | about 300 |
| Opening one skill, when needed | about 2,000 for a middle-sized one (estimate) |

The apps shorten long skill lists themselves, so the real saving depends on how many skills you
would otherwise install. Searching uses word matching on this computer, not an AI call.

## Skill workers

Work is split into parts. Each part gets its own short-lived session with **one skill**. It
opens, works, reports and closes. A closed session uses no tokens.

```
              MAIN SESSION: splits the work, reads only the reports
                 |               |                |
             worker 1        worker 2         worker 3        opened together
             design skill    Postgres skill   copy skill
                 |               |                |
              report          report           report         6 short lines each
                 |               |                |
              closed          closed           closed         no more tokens
                 +---------------+----------------+
                                 |
                  hub joins the changes, runs the tests
                                 |
                       next parts open, or done
```

| State | Meaning | Uses tokens |
|---|---|---|
| Waiting | Needs another part to finish first | No |
| Working | Session is open | Yes |
| Reporting | Sends its report | A few |
| Closed | Finished; can be reopened once if the check fails | No |

Rules:

1. **Only independent parts run together.** If part B needs part A, B waits.
2. **At most 6 workers at once.** More would reach your usage limits sooner. A finished worker closes at once, and a new one takes
   the next piece: carrying the old chat along would cost its tokens again.
3. **Each worker has its own copy** of the project, so workers cannot overwrite each other.
   The hub joins finished copies one at a time and runs the tests after each. If two changed
   the same lines, the main session decides.
4. **Up to 5 skills each,** at most 30,000 characters together. Their text is never loaded into the main session.
5. **Small parts stay in the main session.** Opening a worker has a cost: about 21,000 input
   tokens for a new Codex session and 5,300 for Claude's light model, measured here. So
   workers mainly save **time**. They save tokens only when they keep a lot of reading out
   of the main session.
6. A worker has its own token and time limit, and closes when it reaches one.
7. Workers cannot open workers, approve anything, push, publish or install.

**The report** has fixed short lines, and the hub rejects anything longer:

```
done menu-page (frontend-design)
Menu page built with 3 sections and works on phones.
files: src/menu.html src/menu.css test/menu.test.mjs
tests: 12/12
problem: Prices are placeholders until the owner confirms them.
next: Codex should check keyboard use of the menu tabs.
```

The hub fills in the files and test numbers itself from the real result, so a worker cannot
claim tests that did not pass. Details stay in a file and are opened only if needed.

**Why not binary:** AI models read text pieces, not bytes. The same report was measured with
Claude Haiku on 2026-12-23:

| Format | Tokens |
|---|---|
| Short lines (used) | 98 |
| JSON | 134 |
| Binary, compressed | 233 |
| Binary, 0s and 1s | 721 |

## Usage limits

The dashboard shows the 5-hour and weekly limits of both apps: percent used and when each
resets. Both were read successfully on 2026-12-23.

| App | Where the numbers come from | Cost |
|---|---|---|
| Codex | `account/rateLimits/read` from Codex's own `app-server` | No model call |
| Claude | The limit event that comes with every Claude reply | None extra, but only as fresh as the last reply |

- Each number shows its age. If a number is missing, it says "Unknown", never 0.
- Before a job starts, the hub warns if either app is above 80% of a limit.
- Above 95%, no new worker opens on that app. You choose: wait, or use the other one.
- These percentages cover everything you do in that app, not only twinparley.

## Main agent switch

Three buttons: **Claude**, **Codex**, **Both**. The choice is saved per project.

| Choice | Who does the work | The other agent |
|---|---|---|
| Codex | Codex writes and runs everything | Claude reviews |
| Claude | Claude plans and writes files | Codex runs commands and tests, and reviews |
| Both (default) | The better one for each part leads | Checks that part |

Codex still runs the commands when Claude is the main agent, because Claude's command
sandbox does not work directly on Windows. A switch applies to the next part. Work already
running finishes first, so nothing is lost. The hub suggests a switch when one app is near
its limit, but never switches by itself.

## Panel and connection

A first version of the panel is in [panel/](../panel). It sits above the Claude Code message
box. Working now: connection status, both apps' limits, `Connect`, `Customize`, saved choices.

| Part | Status |
|---|---|
| Green dot for each agent | Working |
| `Connect` opens Codex's own sign-in in the browser. You sign in; no password passes through us | Built; the sign-in itself is not tested, because Codex is already signed in |
| Limits, chat context and cost | Working |
| Other plugins shown as figures, full or hidden; hidden ones return on an alert | Built; figures and alerts for Ponytail and Token Optimizer only |
| Skills installed in either app, usable from both | Working; a plugin's own tools, hooks and panels do not carry over |
| Animations of real activity | Built; the disagreement window opens during a real disagreement |
| Codex: the same dashboard as a page in its in-app browser | Built; Codex does not let plugins draw panels yet |
| 1,223 skills found and opened on demand | Working in both apps |
| Shared memory `.duo/combined.md`, written by a script after each turn | Built for both apps |
| Compress a chat that is 50% full when a turn ends | Built for Claude Code; Codex does this itself |
| Mode and main agent | Used by the hub |
| Parts of the current team job, with Stop | Built |
| Token graphs, on the dashboard and small in the panel | Built |
| Setup page with steps, prompts to paste and live checks | Built |

## Sharing the work between both limits

"Equal" means both limits run down at a similar rate, not the same number of tokens, because
the plans differ in size.

1. In `Both`, a new part goes to the agent whose tightest limit (5-hour or weekly) is less
   used. When they are within 5 points, the agent with the better tryout score gets it.
2. Each agent has a queue. If it is busy, the part waits. It is not started twice.
3. Before a part starts, the hub checks that enough of the limit is left. If not, the part
   moves to the other agent, or waits for the reset time shown on the panel.
   | State | What happens |
   |---|---|
   | Claude used up (5-hour or weekly) | Codex carries on alone; its work waits for review |
   | Codex used up | Claude carries on; parts that need commands wait |
   | Both used up | Work stops, progress is saved, and the panel shows who is back first |
   | A limit cannot be read | Shown as unknown; never treated as used up |

   The panel shows this and the hub does the switching. It never buys extra usage.
4. Progress is saved after every part, so if a session does stop early, the next one
   continues from the last finished part instead of starting again.

## One shared folder

Both agents use `.duo/` in the project, so neither has to be sent the whole conversation:

```
.duo/
  settings.json          mode and main agent
  combined.md            shared memory: decisions, and the newest 40 changes
  combined-old.md        older changes, not read by default
  jobs/<date>-<name>/    one folder per job, never reused
    plan.md              agreed plan and decisions
    reports/             six-line report from each part
    details/             long output, opened only when needed
```

An agent is given the job folder and reads only the file it needs. Reading a file still uses
tokens, so the saving comes from short files, not from the folder itself. `.duo/` is ignored
by Git, so private work is not pushed.

## Graphs

| Graph | What it shows |
|---|---|
| Team or one agent | From Compare: percent more or fewer tokens, and both amounts for each job |
| Team tokens per day | Claude and Codex, last 14 days, from the records in `.duo/jobs/` |
| This chat in Codex | Size of the short copy and of a full copy; an estimate of 4 characters per token |

The graphs show amounts and leave out the reasons. Before the first Compare they say "Not measured
yet". If the team used more tokens, they show the increase. Tokens read again from the cache are
recorded separately and are not in these numbers. Not built: model sizes and budget.

## Modes

Off, Light, Full and Ultra, as described in the design. Type `duo light` in any app or use
the dashboard. The mode is saved per project.

## Repo layout

```
twinparley/
  .claude-plugin/marketplace.json   the list both apps read
  plugins/duo/
    .claude-plugin/plugin.json      Claude's label
    .codex-plugin/plugin.json       Codex's label
    .mcp.json                       connects both to the hub
    skills/duo/SKILL.md             short instructions
    hub/                            the hub, one file per part above
    dashboard/index.html            the page you watch
    catalogue/skills.json           links, versions and licences, not copies
    settings.json                   model names, limits, roles
  install.mjs                       the paste-to-install command
  test/                             runs with fake agents, costs no tokens
```

Node only, with no extra packages.

## When something goes wrong

| Problem | What happens |
|---|---|
| One login has expired | It says which, shows the login command, and the other keeps working alone |
| An agent hits its usage limit | The work pauses and is saved; you choose to wait or continue with the other |
| An agent stops answering | One retry, then the part is marked stuck and shown to you |
| The budget is reached | Everything stops before the next call and asks you |
| A skill was moved or deleted | The next skill for that job is offered |
| The PC restarts | The hub continues from `.duo/`; unfinished edits return to the last checkpoint |

## Proven and not proven

| | Status |
|---|---|
| Claude and Codex each answer, use a fixed format, and continue a conversation | Tested |
| Each can start a program through the MCP plug | Tested |
| One plugin folder installs into both apps | Tested with a dummy plugin, from a local folder |
| Codex is stopped from writing outside the project | Tested |
| Every catalogue skill's file exists on GitHub | Checked 2026-12-23 |
| The skills themselves work well in Claude and Codex | Not tested |
| Installing and removing from GitHub, both apps | Tested on 2026-12-23 |
| Claude and Codex working and debating through the hub | Tested with real agents; a real disagreement only with pretend agents |
| How many tokens it reduces | None on the one job compared so far: the team used 168% more than one agent before version 0.7 and 53% more since. On a 10-module job it used 130% more, with equal quality |

## Later: open problems with a reward

An idea to try once the hub works: give both agents a public bounty problem and see whether two
do better than one. Start with a small one that has an automatic check. The user creates any
account, reads the rules on AI help, and approves every submission.
