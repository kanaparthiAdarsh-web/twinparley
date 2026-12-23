`index.mjs` has a small cache class with several bugs. Fix it so all of this is true. Keep the class name and method signatures.

- `new Cache(max, ttl, now = Date.now)`: holds at most `max` entries, each for `ttl` milliseconds. An entry is expired once `now() - time it was set >= ttl`.
- `set(key, value)` stores a value and returns the cache. Setting an existing key replaces the value, restarts its time and makes it the most recently used.
- `get(key)` returns the value, or `undefined` if missing or expired, and makes the entry the most recently used. It does not restart the time.
- `has(key)` says whether a live entry exists. It does not change which entry was used most recently. A stored `undefined` counts as an entry.
- When adding a new key would exceed `max`, expired entries are removed first. Only if it is still full is the least recently used live entry removed.
- `size` is the number of live entries.
- With `max` 0, nothing is ever stored.
