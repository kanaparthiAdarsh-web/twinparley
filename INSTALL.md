# Set up twinparley

About 5 minutes. Tested on Windows; Mac and Linux are not tested yet.

## 1. What you need

- [ ] Claude Code, signed in
- [ ] Codex, signed in
- [ ] [Node](https://nodejs.org) 22 or newer (`node --version` shows it)
- [ ] [Git](https://git-scm.com)

## 2. Add it to Claude Code

Paste this into a Claude Code chat:

```
Please install the twinparley plugin. Run these two commands, one after the other:

claude plugin marketplace add kanaparthiAdarsh-web/twinparley
claude plugin install twinparley@twinparley

If a command fails, stop. Show me the error and explain it in plain words. Change nothing else.
```

Or run the two commands in a terminal yourself. Then open a new chat.

**It worked if** a small twinparley panel shows above the message box. `/twinparley` hides or shows it.

## 3. Add it to Codex

Paste this into a Codex chat:

```
Please install the twinparley plugin. Run these two commands, one after the other:

codex plugin marketplace add kanaparthiAdarsh-web/twinparley
codex plugin add twinparley@twinparley

On Windows, if "codex" is not found, use the newest codex.exe that works under %LOCALAPPDATA%\OpenAI\Codex\bin\*\

If a command fails, stop. Show me the error and explain it in plain words. Change nothing else.
```

## 4. Approve the scripts in Codex

Only you can do this. Codex does not run a plugin's scripts until you approve them.

1. Close Codex and open it again.
2. Type `/hooks` in a chat.
3. Look at the four twinparley scripts and approve them.

They read and update the shared notes in `.duo/combined.md`, and show when Codex is working.

## 5. Check it

In either app, type:

```
Open the twinparley setup page
```

The page checks each step on your computer and shows what is still to do.

## 6. Try it

Open a project that uses Git and type:

```
Use both agents to build: a small to-do page with tests
```

A team uses more tokens than one agent. To save tokens, choose one main agent on the dashboard: it then works alone unless you ask for both.

## What you see while both agents build

Claude's phases appear as sessions beside your chat in the Claude desktop app. Codex's phases appear as chats in the Codex app.
Both are archived, not deleted, when the job ends.

## If something fails

| Problem | Try |
|---|---|
| `codex` is not found on Windows | Use the full path of the newest `codex.exe` under `%LOCALAPPDATA%\OpenAI\Codex\bin` |
| No panel in Claude Code | Open a new chat, then type `/twinparley` |
| Codex changes are missing in `.duo/combined.md` | Do step 4 |
| "Limits appear after Claude Code has been used in this project" | Send one message in Claude Code in this project |
| A team job does not start | The project must use Git: run `git init`, then save a first commit |

Still stuck? [Open an issue](https://github.com/kanaparthiAdarsh-web/twinparley/issues) with the error text. Leave out passwords and keys.

## Update

```
claude plugin marketplace update twinparley
claude plugin update twinparley@twinparley
```

```
codex plugin marketplace upgrade twinparley
codex plugin add twinparley@twinparley
```

Then open a new chat in each app.

## Remove

```
claude plugin uninstall twinparley@twinparley
```

```
codex plugin remove twinparley@twinparley
```

Your projects keep their `.duo` folder, and downloaded skills stay in `.twinparley` in your home folder. Delete them if you don't need them.
