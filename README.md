<h1 align="center">twinparley</h1>

<p align="center"><strong>Claude Code and Codex, working as one team.</strong><br>
Ask once. They debate the plan, split the work, check it, and you decide.</p>

<p align="center">
  <img src="https://img.shields.io/badge/works%20in-Claude%20Code%20%2B%20Codex-23272f?style=flat-square" alt="Works in Claude Code and Codex">
  <img src="https://img.shields.io/badge/licence-MIT-23272f?style=flat-square" alt="MIT licence">
  <img src="https://img.shields.io/badge/packages%20to%20install-0-23272f?style=flat-square" alt="No extra packages">
</p>

<p align="center">
  <a href="assets/film.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="assets/film-still.png">
      <img src="assets/film.gif" width="800" alt="A short animation. You ask both agents to build a booking page. Claude proposes three phases, Codex proposes two, and they agree on two. Each builds one. Codex checks the result and finds a fault, Claude fixes it. When Claude reaches its limit, Codex carries on.">
    </picture>
  </a>
</p>

<p align="center"><a href="#install"><strong>Install</strong></a> &middot; <a href="INSTALL.md">Setup guide</a> &middot; <a href="#numbers">Numbers</a> &middot; <a href="#privacy">Privacy</a> &middot; <a href="assets/film.mp4">Watch as video</a></p>

You pay for two coding agents, and they don't know about each other. twinparley is one plugin for both apps. It gives them the same
memory and the same dashboard, and lets them work together on a big job when you ask.

## Install

You need Claude Code and Codex, both signed in, [Node](https://nodejs.org) 22 or newer, and [Git](https://git-scm.com).

**Claude Code**

```
claude plugin marketplace add kanaparthiAdarsh-web/twinparley
claude plugin install twinparley@twinparley
```

**Codex**

```
codex plugin marketplace add kanaparthiAdarsh-web/twinparley
codex plugin add twinparley@twinparley
```

Then open Codex again and type `/hooks` to approve the four twinparley scripts. The [setup guide](INSTALL.md) has every step, a prompt you can
paste instead of typing commands, and help if something fails.

## Try it

Type one of these in Claude Code or in Codex:

| You type | What happens |
|---|---|
| `Use both agents to build: a booking page with email reminders` | They agree on a plan, split it and build it |
| `Research with the team: which payment service fits a small shop in India?` | Both search the web, a script checks the sources, and the answer is saved in your project |
| `Debate: should we use SQLite or Postgres here?` | Both argue until they agree, or you see both sides |
| `Open the twinparley dashboard` | Limits, tokens and settings on one page |

## How a team job runs

1. **The two bosses debate.** Claude and Codex plan with their best models. One plans; the other explains the plan back, then agrees or
   objects. If they still disagree after 5 rounds, no work starts and you decide.
2. **They divide the work.** Phases that don't need each other run at the same time, on both apps.
3. **Cheaper models do it.** Easy phases get a small model, hard ones a stronger one. The boss picks up to 5 skills from GitHub for each
   phase, only ones that fit.
4. **Both bosses check.** The tests run, then Codex checks everything, then Claude. Open points are fixed and checked again, at most twice.
   The job counts as finished only when both agree. If one is out of limit, the other checks alone and the report says so.
5. **Hand over.** The work arrives as unstaged changes. Nothing is committed or published without you.

**You can watch it.** In the Claude desktop app, Claude opens its phases as sessions beside your chat. Codex's phases show as chats in the
Codex app. When the job is done, they are archived, not deleted.

If one agent reaches its limit in the middle, the other carries on from the same files. This also works in a normal chat: when a used-up limit
cuts off your request, the other app finishes it in the background. If that needs publishing, paying or installing, it leaves that step to you.

## What you get

- **Shared memory.** `.duo/combined.md` records which agent changed which files. A script writes it, so it costs no tokens to write.
- **One dashboard.** Both 5-hour and weekly limits, team tokens per day, and the mode.
- **1,223 skills on demand.** Two small tools find and open one skill when it is needed, instead of loading them all. A [hand-made map](panel/skill-map/README.md) settles 62 common jobs, so the same kind of work gets the same skill.
- **Karpathy guidelines built in.** Four habits for coding: think first, keep it simple, change only what is needed, and check the result. Written by [others](https://github.com/multica-ai/andrej-karpathy-skills) from Andrej Karpathy's public remarks; he did not make or endorse this plugin.
- **Premium UI built in.** One short design skill, about 1,000 tokens, for websites, dashboards, app screens and scroll-driven 3D pages. Written for twinparley from the ideas of [ten well-known design skills](panel/NOTICE.md#premium-ui).
- **Research that is kept.** Claude looks for facts, options and steps; Codex looks for doubts, criticism and mistakes. A script then opens every
  source and looks for the exact words behind each point, which costs no tokens. All of it stays in `research.gemini/`, so the next chat reads one
  short summary instead of searching again. You can add a Gemini Deep Research report: you paste the question and copy the report, and the
  plugin saves it. It never operates the Gemini website, because Google's terms do not allow that.
- **Autopilot.** Say "an app like X": the agent studies what X shows in public, suggests improvements, asks you once, then builds with the right skills and checks the result.
- **Human mind.** A short skill on how people notice, wait and choose, and how to spot manipulation.
- **Your Claude chat in Codex.** A short copy, so you can carry on in the other app.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/dashboard-dark.png">
    <img src="assets/dashboard-light.png" width="560" alt="The twinparley dashboard: both agents connected, their 5-hour and weekly limits, mode and main agent, team tokens against one agent, and team tokens per day.">
  </picture><br>
  <sub>The dashboard, with example data.</sub>
</p>

## Numbers

**A team costs more tokens than one agent.** Both work by default because that is quicker when a job splits well. Questions and
small edits stay with one agent. To use fewer tokens, choose Claude or Codex as main agent on the dashboard: that one then works alone unless you ask.

| Job | One agent | Team | Result |
|---|---|---|---|
| Small, two parts | 23k tokens | 36k tokens | Both passed the tests |
| Big, 10 modules | 62k tokens, about 7.5 minutes | 144k tokens, under 5 minutes | Both passed 35 of 35 hidden tests |

One run each, so these are examples, not averages. The team was quicker on the big job, but its code was written by a different model, so
this does not prove that teams are faster. In that job, the second agent found three faults in the first one's work.
Both were measured before version 0.9, which adds skills, a second check and stronger planners, so expect a team to use more now:
a small bakery page with an order form took 161k new tokens and 3.5 minutes in one test run.
[Spec and tests](results/big-job) &middot; [details](docs/architecture.md#the-hub-as-built)

**Use a team for** a second look at work that matters, decisions worth arguing about, and carrying on when one app is out of limit.
**Choose one main agent** when tokens matter more than time.

Ask for a comparison and twinparley measures your own job both ways. That costs extra tokens.

## Privacy

twinparley has no online service and no account, and collects nothing. It runs on your computer and uses the Claude and Codex logins you already have.

- Your work goes to Anthropic and OpenAI as it does without the plugin. Both agents work by default, so
  **both** companies see the parts of the project their agent works on. Choose one main agent to stop that, except when you ask for a team
  or a limit is used up.
- When a used-up limit stops your chat, your last messages go to the other company's agent by themselves, so it can finish. Text that looks
  like a key is removed first. Mode `off` stops this.
- Apart from such a takeover, the Claude chat copy stays on your computer until you write in it in Codex; then Codex sends it to OpenAI. `Customize` turns it off.
- A skill is downloaded from its author's GitHub page when an agent opens it, and checked against the version in our index. 26 with risky
  wording wait for your yes. The check finds common tricks; it does not prove a skill is safe.
- In Claude Code, a chat that is at least half full is compressed after a turn. `Customize` turns it off.
- `.duo/` and `research.gemini/` stay out of Git.
- For research, both agents get the question and web search, but not your files. The sources are opened from your computer, so those websites
  see your internet address.

## Known limits

- Tested on one Windows computer. Mac and Linux are not tested yet; [tell us](https://github.com/kanaparthiAdarsh-web/twinparley/issues) how it goes.
- Team jobs need a project that uses Git.
- Taking over a stopped Codex chat needs Claude Code to be open. Taking over a stopped Claude chat needs only that chat's app.
- The source check proves that the words are on the page, not that the page is right.
- Codex does not let plugins draw a panel, so there the dashboard is a page in its browser.

## More

[Setup guide](INSTALL.md) &middot; [every feature](panel/README.md) &middot; [how it works](docs/architecture.md) &middot;
[master architecture](docs/master.md) &middot; [the 1,223 skills](docs/skill-catalogue.md) &middot; [first plan](docs/design.md) &middot; [the experiment](docs/proof.md)

To run the tests: `npm test`. They use fake agents, so they cost no tokens. `node assets/render.mjs` makes the film again.

## Licence

[MIT](LICENSE). Work by others is listed in [NOTICE.md](panel/NOTICE.md). twinparley is not made or endorsed by Anthropic or OpenAI; Claude,
Codex and their logos belong to them.
