# Skill map

One file per section. For each job: when it applies, which skills to use (best first) and what not to use it for.

`scripts/skills.mjs` reads these files; the agents do not, so the map costs no tokens. `find_skill` returns:

1. **Map:** a job here that matches the words. Its skills come first.
2. **List:** the pinned skills in `catalogue/index.json`, and the ones installed on this computer.
3. **Wider:** only on request, a search of the public skills.sh directory. Opened only with the person's yes.

**To add a job:** copy a block. `When` holds phrases separated by `|`; a phrase matches if all its words are in the search,
and longer phrases win. `Use` holds up to 3 ids. `Not` and `Note` are optional. `node --test test/skills.test.mjs` checks that
every id exists, none is held back, and every phrase finds its own job.
