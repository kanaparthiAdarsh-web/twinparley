# twinparley: design

Status: the first plan, kept as a record. Much of it is not built: approvals in the dashboard, tryouts,
break-it testers, launch and sales, trading. What exists today is in [architecture](architecture.md) and
the [README](../README.md).
The name changed from duo-debate to twinparley. You still type `duo` for commands.
How the parts fit together: [architecture](architecture.md). The skills:
[catalogue](skill-catalogue.md).

## Proof first

An outside review by ChatGPT said to prove the idea before building the platform. Its main
claims were checked, and the plan changed:

- Compare three ways on the same tasks: Codex **alone** checking itself, Codex plus an
  independent Claude **review**, and a **debate** before the work plus the same review.
- Success tests are written first. Agents work on a throwaway copy without them.
- Models are fixed, and every job has limits on calls, tokens and time.
- Start with 5 tasks, so 15 runs. That can only show large differences.
- **Continue** with debate if it clearly passes more tests than review for a fair token cost.
  If review does as well, keep review and drop debate. If neither helps, stop.

For the full product this also means: agents work on a separate copy of your project, which
changes only after you approve; each approval covers one exact action, once; and debate
starts only on a real disagreement.

## What you asked for

One new skill, installed in both Claude Code and Codex, that makes them work as
founder and co-founder on one product. You give a goal. They split it, question each
other, agree, do the work, and check each other. One dashboard shows everything, and
you are the only one who approves.

## What you see

```
+-- twinparley -------------------- Goal: Launch my bakery site -- [Stop] -+
| CLAUDE  founder                   | CODEX  co-founder                    |
| Sonnet - planning section 2       | gpt-6.2-sol - coding section 1       |
| "Orders or only a menu?"          | "Menu page done, 4 checks pass."     |
+-----------------------------------+--------------------------------------+
| SECTIONS                          | NEEDS YOU (1)                        |
| 1 Menu page     Codex   checking  | Push 3 commits to GitHub             |
| 2 Launch plan   Claude  debating  | exact command shown here             |
| 3 Ad copy       Claude  waiting   | [Approve]  [Reject]                  |
+-----------------------------------+--------------------------------------+
| TOKENS  Claude 41k   Codex 63k (52k cached)   Budget 200k [====----]     |
| Chat to both: [ type here...                                    ] [Send] |
+--------------------------------------------------------------------------+
```

This is one new page in your browser showing both agents. It does not merge the Claude and
Codex app windows themselves; no supported way to do that was found or tested.

## How it works

A small local program, the **hub**, runs on your PC. It starts Claude and Codex through
their own command-line tools and your own logins, passes messages between them, and
serves the dashboard.

It is packaged as **one plugin with an MCP server and a short skill**, installed in both
apps. MCP is the standard plug both apps already support, so either one can start the hub
and use the same tools: start, ask, debate, propose an action, status.

0. **Ask you first.** Before a new goal it asks up to 5 short questions, then shows what
   it understood. Later questions appear only when your answer would change the work.
   Agents must point to a file, test or source for factual claims, or mark them "unsure".
   This reduces made-up answers; nothing removes them completely.

1. **Split.** Claude turns the goal into at most 6 sections, each with an owner, a
   reviewer, and a check that proves it is done.
2. **Question.** Codex challenges the split. Questions only you can answer reach you
   together, once.
3. **Debate.** For risky sections only, both answer separately, then exchange just their
   disagreements. Maximum 3 rounds. If they still disagree, you see both sides and choose.
4. **Work.** Independent sections run together, each in its own short session with one skill
   and its own copy of the project. It reports, closes, and stops using tokens. See
   [skill workers](architecture.md#skill-workers).
5. **Check.** The other agent reviews the real result, and the section's check is run.
6. **Approve.** Anything that leaves the project folder waits for your click.

## Using it

**Where you type:** either app, or the dashboard chat. All three reach the same project.
The app you type in does not decide who does the work; the roles table and scores do. You
can override it: "Codex leads this" or "Claude leads this".

**Who agrees:** the leader does the work and the partner must agree it passes. You then get
one joint answer in the app where you asked, with any disagreement shown. Agents agreeing
is never the same as your approval; "your click" actions still wait for you.

| Mode | What happens | Tokens |
|---|---|---|
| Off | Claude and Codex work separately, as today | None extra |
| Light | One agent works, the other does one quick check | Fewest |
| Full (default) | Split, debate risky parts, check each other | Medium |
| Ultra | Debate every part; top models review all of it | Most |

**Where you watch:** the dashboard shows the mode, each agent and model, work and debate
rounds, running sessions, tools and skills in use, tokens, and approvals. Typing "duo
status" in either app gives a short text version. It shows only sessions twinparley
started, not other Claude or Codex windows you have open.

## Who does what

These are defaults. The split can swap them, and you can too.

| Work | Leads | Partner's job |
|---|---|---|
| Planning, strategy, marketing, ad copy | Claude | Codex asks the hard customer questions |
| Coding, running commands and tests | Codex | Claude reviews |
| Debugging | Claude finds the cause | Codex makes the fix |
| Browser work (version 2) | Claude | Codex fixes what is found |

Each has a short, steady personality: Claude is the product-minded founder, Codex the
practical engineer. It is about two lines of prompt each. They stay openly AI, and never
pose as real people in ads, reviews or messages.

## Tryouts and scores

- For each kind of work, both agents get the same small test with a pass/fail check. The
  winner leads that kind of work. A tie uses the table above.
- Results are saved, so a tryout runs once per kind of work, not on every job. Real job
  results keep updating the score.
- Agents do not learn permanently from this. What improves is the saved scores and rules.

## Which model does the work

| Level | Claude | Codex | Used for |
|---|---|---|---|
| Light | Haiku 5.5 | gpt-6-luna | Simple edits, summaries |
| Normal | Sonnet 5.6 | gpt-6.2-sol | Most work |
| Top | Opus 5.6 | gpt-6.3-astra | Hard debates, rescue, one final review |

A section starts at the lowest level that fits. If its check fails twice, or the reviewer
rejects it twice, the top model takes over. The Codex names come from the model list on
this PC. It has gpt-6-astra, 6.2-astra and 6.3-astra, but no "6.3.2".

**Small agents ask, top agents decide.** One light agent per side lists doubts first and
does small jobs. A normal model answers. The top model sees only a short summary and the
result, like an assignment being submitted. Opus models are not used as small agents,
because they cost more. Names live in one settings file because they change often.

## Token saving

Measured here on 2026-12-23 with tiny Codex questions:

- A new Codex call used about 21,400 input tokens before doing any work.
- Turning off your settings, plugins and apps only reduced that to about 18,000.
- A new Claude call used about 5,300 with your plugins turned off (tested on Haiku), and
  continuing it reused those from cache. So small jobs go to Claude's light model first.
- Codex reports running totals, so the hub must count the difference per turn.
- Continuing the same conversation resent about 21,500, nearly all of it cached.

So the rules are: few calls, continue conversations, send file paths and not file
contents, use short fixed-format replies, skip debate on easy sections, and stop at your
budget. Caveman and Ponytail ideas become a few lines of house rules.
Two agents will normally still use more tokens than one.

**Graphs on the dashboard** show how much was reduced, without listing reasons. The figure
comes only from Compare, which runs the same job with and without twinparley. Until then it
says "Not measured yet", and an increase is shown as an increase.

## Skill library

GitHub's search reports about 9.5 million files named SKILL.md (checked 2026-12-23).
Copying them all is not possible in practice, and many are duplicates, poor or unsafe.
A skill is also a set of instructions an agent reads; it does not train the model.

So we use a **catalogue of the most-installed skills in 12 domains**, up to 100 in each,
with no repeats: see [the catalogue](skill-catalogue.md). It includes 100 hand-picked first
choices. It stores links, versions and licences, not copies.

- An agent receives only the one skill its section needs, never the whole catalogue.
- You see the source, licence and any scripts before a skill is used for the first time.
- **For Codex:** a short translation note is added automatically. Skills that depend on
  Claude-only features go to Claude.
- You can add more by GitHub link.

## Break-it competition

Once something works, both agents compete to break it. A point counts only if the problem
can be repeated. The other agent fixes it, and the fix is retested.

| Tester | What they try |
|---|---|
| Small child with a parent's phone | Random taps, repeated buttons, accidental purchases |
| Older person | Small text, unclear buttons, slow reading |
| Non-technical person | Wrong input, back button, giving up halfway |
| Technical person | Odd settings, shortcuts, slow network |
| Professional tester | Every path, limits, empty and huge values |
| Attacker | Login, permissions, leaked data, unsafe input |
| Crowd | Load test with rising traffic |

Attack and load tests run only on your own app, on this PC or a test copy, with a traffic
limit. These testers are simulations; they do not replace trying it with real people.

## Launch, sales and automation

- Research, positioning, launch plan, posts, ad copy, landing page and pricing ideas.
- **Telegram:** through its official bot system. **WhatsApp:** through the official
  Business platform, only to people who agreed to receive messages. No bulk spam.
- Every message campaign, post or advert waits for your click.

## Trading

Research, testing a strategy on past prices, and practice trading with pretend money.
It never places real trades, moves money, or tells you personally what to buy.

## Permission

"Full permission, only the user approves" becomes:

- **No asking:** reading, planning, debating, editing and testing inside the project folder.
- **Always your click:** pushing to GitHub, publishing, sending messages, installing
  software, deleting existing files, and anything outside the folder. The exact action is shown.
- **You do it yourself:** passwords, payments, real trades, ad spending, and accepting terms.

**How this is enforced:** agents cannot do a "your click" action themselves. They send the
hub a proposed action, the dashboard shows it, and only the hub runs that exact action
after you press Approve. The hub saves a checkpoint before each section; if a section
deleted existing files, they are restored until you approve the deletion.

Codex keeps its sandbox on. Claude gets file tools but no free command line: when it needs
a command, such as while debugging, it asks and Codex runs it. The dashboard is reachable only from this PC and needs a secret
key that changes every run, because its buttons can start real actions.

## Dots and "Sky"

- **Dots** are OpenAI's always-on agents. News reports say Codex command-line support
  exists only behind a switch that is off by default. Not in version 1; possible later.
- **"Sky drive / Sky rocket":** I could not find this release. I need a link or exact name.

## Approaches considered

1. **Local hub as an MCP plugin plus a short skill in both apps (chosen).** Gives a real shared dashboard,
   one approval place, and works the same from either side.
2. **Skill text only, one agent calling the other.** Smallest, but no live dashboard, and
   Codex may be unable to start Claude from inside its sandbox.
3. **Extend claude-octopus.** Many features already, but large and built around many
   providers, which works against low token use.

## Build order

0. **Connection check:** done on 2026-12-23; both sides work separately. The first build
   step joins them.
1. **Version 1, the working pair:** MCP plugin in both apps, dashboard, first questions,
   split, debate, parallel skill workers, tryouts, small-to-top models, approvals, token counts and budget, and a
   skill catalogue, graphs, and paste-to-install setup. Does planning, marketing copy and coding.
2. **Version 2, break it:** browser clicking, the seven testers, load tests, adding skills by GitHub link.
3. **Version 3, sell it:** launch playbooks, Telegram, then WhatsApp.
4. **Version 4:** practice trading, dots and other new agents once officially available.

Each version is usable by itself and is approved separately.

Built with Node, which is already installed, and no extra packages. Progress is saved in
a `.duo` folder in the project so a stopped run can continue. Tests use fake agents, so
they cost no tokens; one small live run proves the real connection.

## Known and not known

| | Status |
|---|---|
| Codex answers, uses a fixed format, and continues a conversation | Tested, works |
| Codex blocked from writing outside its folder, and in read-only mode when continuing | Tested on this PC, works |
| Claude answers, uses a fixed format, and continues a conversation | Tested, works |
| MCP plug in Codex: starts a program and opens a local port | Tested with a throwaway server, works |
| MCP plug in Claude: starts a program and opens a local port | Tested with a throwaway server, works |
| Claude doing browser work when started by the hub | Not tested; decides version 2 |

A second, older Codex copy on this PC cannot read your settings, so the hub picks a copy
that reports it is signed in, instead of using a fixed location.

## Proof results so far

| Task `pool`, one run each | Tests passed | New tokens | Cached tokens | Time |
|---|---|---|---|---|
| Codex alone, checking itself | 17/17 | 29,411 | 271,321 | 270 s |
| Codex plus Claude review | 17/17 | 32,757 | 255,952 | 202 s |
| Debate, then review | 17/17 | 72,632 | 349,964 | 248 s |

All three passed, so this task cannot show which way is better. The two agents agreed at
once, so the debate added cost without changing the plan. One run is too few to conclude.
An earlier attempt was invalid because of a setup fault and is not counted.

### Codex alone on all five tasks, one run each

| Task | Tests passed | New tokens | Time |
|---|---|---|---|
| `csv` | 17/17 | 10,029 | 66 s |
| `cache` | 12/12 | 6,563 | 87 s |
| `repeat` | 16/16 | 15,629 | 118 s |
| `cart` | 16/16 | 14,118 | 159 s |
| `pool` | 17/17 | 29,411 | 270 s |

Codex alone passed everything (78 of 78 tests), so a second agent had nothing to improve
here. On small, clearly described tasks, there is no evidence yet that review or debate is
worth its cost. These tasks cannot show whether it helps on larger or unclear work.

### Small model alone (`gpt-6-luna`), one run each

| Task | Tests passed | New tokens | Time |
|---|---|---|---|
| `csv` | **15/17** | 28,319 | 124 s |
| `cache` | 12/12 | 23,781 | 81 s |
| `repeat` | 16/16 | 24,929 | 90 s |
| `cart` | 16/16 | 18,575 | 141 s |
| `pool` | 17/17 | 25,785 | 103 s |

It passed 4 of 5 tasks and used more new tokens than the large model (121,389 against
75,750). Codex's limits read 21% (5-hour) and 52% (weekly) both before and after, and still
did after the four review runs below. The four large-model runs took the 5-hour figure from
17% to 21%. These are whole percentages, may update late, and include any other Codex use,
so this only suggests that the small model costs much less of the limit.

`csv` was then run four times with the small model plus a Claude review: 17/17 each time,
but Claude found nothing because the first version was already right. So the small model is
inconsistent on this task, and **whether a review catches its mistakes is still untested**.
