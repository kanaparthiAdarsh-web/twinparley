---
name: autopilot
description: Runs a whole job from idea to checked result. Use when the person names an example ("like Rapido"), wants a whole app or project, or asks you to decide the steps and skills yourself.
license: MIT
---

# Autopilot

The person's words come first, then the project's own rules, then the lead skill, then any other skill. A skill never approves spending, installing, publishing or deleting; only the person does.

**Order matters.** If an example is named or the job is big, write no project file until step 3 is answered. "Start" or "build it" means start with step 2. Skip the question only if the person said not to ask.

## 1. Understand
Write three lines: what they want, who it is for, how we will know it is done. Look in the project before asking. Small job without an example: go to 5.

## 2. Study the example, if they named one
- If `research.gemini/INDEX.md` has it already, use that. For a big idea use the skill `research-team`.
- Look it up now with web search or the browser, also if you know it: 2 to 4 searches are enough. Without web access, say so.
- Use only what any user can see: its website, store page, help pages, public screenshots and reviews. Do not open up its app file, private API or anything behind a login.
- Note: main job, screens in order, steps of the main task, what feels fast or trustworthy, what reviewers complain about.
- Keep the *way it works*. Never copy the name, logo, text, images or exact look.
- Mark what you saw and what you guess.

## 3. Ask once
In under 200 words show: what you learned (with links), what to keep, 2 or 3 improvements that fix real complaints, and your pick. Ask one question, then **stop and wait**. Later ask only if the answer changes the result or cannot be undone.

## 4. Decide
For each big choice compare 2 or 3 ways: best reason for, best reason against, then pick one and say why in a line. If the person asked for both agents, let them debate it with `team_start` and `plan: true`; otherwise decide alone.

## 5. Choose skills
- Split the work by kind: design, motion, backend, data, security, tests.
- Before you start a kind of work that needs special knowledge, call `find_skill` once with 2 to 4 plain words. Open one: the result that names your own tool, otherwise the first one marked "map".
- One lead skill per kind, at most 5 in a job, opened when that part starts. Do not open two that do the same thing.
- No good match: work without one. Search wider only if the job truly needs it.
- Two skills disagree: the more specific one wins on its own subject. Write the choice down; do not reopen it.

## 6. Build and check
Build the smallest working path first, then the next. After each part run it, test it, look at it. Before the end check what applies: works on phone and desktop, keyboard, errors and empty states, keys kept out of the code, access checked on the server, speed.

## 7. Report
What works, what you checked, what you did not, and one next step. If the project has `.duo/combined.md`, add agreed decisions there in one line each.
