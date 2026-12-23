# twinparley panel

A panel above the Claude Code message box. It shows whether Claude and Codex are connected,
how much of each 5-hour and weekly limit is used, and lets you choose the mode and the main
agent. Choices are saved in `.duo/settings.json` in the project. Reading the limits makes no
model call. `Customize` picks what is shown; `/twinparley` hides or shows the panel.

This is a preview: the mode and main agent are saved, but nothing acts on them yet.
Needs Node. Codex is looked for on PATH and in the Codex desktop app's folder on Windows.
