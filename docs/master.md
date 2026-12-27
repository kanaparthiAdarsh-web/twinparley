# Master architecture

How twinparley goes from one sentence to a checked result without getting lost. It is built like a building: survey the
ground, draw one plan, call the right trade for each job, inspect every floor.

```
 YOU: "an app like X"
        |
 1 SURVEY     understand: what, for whom, how we know it is done ......... autopilot
        |     an example named? study what X shows in public
 2 PLAN       show what to keep and what to improve, ask ONCE, wait ...... autopilot, human-mind
        |     big choice: compare 2-3 ways, pick one, write it down
        |     both agents asked for? they debate until they agree ........ team_start
 3 TRADES     split by kind of work, one lead skill for each ............. find_skill
        |
        |        A  MAP     62 settled jobs ............ first
        |        B  LIST    1,223 pinned skills ........ if the map has no job for it
        |        C  WIDER   the public directory ....... if A and B have nothing; opened only with your yes
        |
 4 BUILD      smallest working path first, open a skill only when its part starts
        |
 5 INSPECT    run it, test it, look at it on phone and desktop, check security and speed
        |     both agents asked for? both check until both agree
 6 HAND OVER  what works, what was checked, what was not, one next step
```

## Who decides

You, then the project's own rules, then the lead skill, then other skills. A skill never approves spending, installing,
publishing or deleting. If two skills disagree, the more specific one wins on its own subject.

## The sections

Each has its own file: when a skill applies, which one, and what **not** to use it for.

| Section | Covers |
|---|---|
| [Design](../panel/skill-map/design.md) | screens, color, logo, type, layout, cleaning up a generic look |
| [Motion and 3D](../panel/skill-map/motion-3d.md) | scroll effects, scroll worlds, clicks, 3D, Blender, motion graphics |
| [Frontend](../panel/skill-map/frontend.md) | React, design systems, keyboard, page speed, image compression |
| [Backend](../panel/skill-map/backend.md) | APIs, Postgres, Redis, rate limits, keys, server speed |
| [Security](../panel/skill-map/security.md) | web, API, login, Redis, Android, threat plans |
| [Testing](../panel/skill-map/testing.md) | unit, browser, API, APK, load |
| [Infrastructure](../panel/skill-map/infrastructure.md) | Docker and Compose |
| [Desktop and mobile](../panel/skill-map/desktop-mobile.md) | Tauri, Electron, Mac, phone feel, Android |
| [Video and images](../panel/skill-map/media.md) | AI video, video from code, AI images |
| [Research and browser](../panel/skill-map/research.md) | studying an example, web research, browser, Instagram |
| [Thinking and planning](../panel/skill-map/thinking.md) | whole projects, how people choose, ideas, plans |
| [Code](../panel/skill-map/code.md) | bugs, writing, review |

## How this saves tokens

- **The agents never read the map.** A script does. The files hold about 12,000 characters; an agent sees only its own job.
- **Short answers.** For a settled job `find_skill` now answers in about 440 characters instead of 760 (average of the 62 jobs).
- **One skill per kind of work,** opened when that part starts, at most 5 in a job. Nothing is compared twice.
- **One agent by default.** Two agents used more tokens in every measured job, so the second joins only when you ask or when tests
  still fail after three tries.
- **Our own skills are short:** 2,500 to 4,000 characters each.

## Why not every skill on GitHub

GitHub's search counted about 9.3 million files named SKILL.md on 27 December 2026. Many are copies, and nobody has checked them.
The map and the list answer first. The wider search looks through the public skills.sh directory, which holds a part of them.
The agent may run that search by itself, and it sends only the 2 to 4 search words to skills.sh. It hides skills with under 500
installs, checks the text for common tricks, and opens one only after your yes.

## Limits

- The map settles the usual choice. If your words name a tool it does not cover, such as Prisma, that tool's skill is shown too.
- Team workers get no skill of 15,000 characters or more, so some map skills (logo, scroll effects, Tauri) reach only a normal chat.

## What it will not do

- Copy another company's name, logo, text or exact look, or open up its app file.
- Get past a login. Instagram: public pages only, and it stops if Instagram asks for a login.
- Build things that deceive or pressure people. `human-mind` explains manipulation so you can spot it.
- Spend, install, publish or delete without your yes.

## What was tested (27 December 2026)

- Every phrase in the map finds its own job, and every skill in it exists: automatic test.
- Claude chats (Sonnet 5.6), one run each. "An app like Rapido": it studied Rapido, suggested three improvements, asked once and
  stopped. With many other plugins installed and no hint: a Redis job opened only `redis-security`, a landing page opened
  only `premium-ui`, and a simple question opened nothing.
- Three skills from the wider search were opened from GitHub.
- Not tested: the same in a new Codex chat, a whole project from start to finish, and a scroll world built with these rules.

More detail on the parts: [architecture](architecture.md).
