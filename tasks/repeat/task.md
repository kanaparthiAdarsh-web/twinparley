Write `index.mjs` exporting `occurrences({ start, unit, every = 1, count, until, except = [] })`. It returns the dates of a repeating event as `YYYY-MM-DD` strings, in order, beginning with `start`.

- `unit` is `'day'`, `'week'`, `'month'` or `'year'`. The event repeats every `every` units.
- If a month has no such day, use that month's last day, but later months go back to the original day: 31 January, 28 February, 31 March. Yearly events starting on 29 February work the same way.
- `count` is how many dates the rule makes. `until` is the last allowed date, and is included. If both are given, stop at whichever comes first. If neither is given, throw `RangeError`.
- Dates in `except` are left out of the result, but still use up `count`.
- Throw `RangeError` for an unknown unit; for a date that is not a real date written as `YYYY-MM-DD`, including in `until` and `except`; or if `every` or `count` is not a whole number of at least 1.
- If `until` is before `start`, return `[]`.
- The result must not depend on the computer's time zone.

Use no packages.
