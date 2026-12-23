# shopkit

A small shop back end in plain Node (22 or newer), ES modules, no packages. All money is whole cents.
"Whole" means an integer. Each module also gets its own tests in `test/`, run with `npm test`.

## src/money.mjs
- `parseMoney(text)` returns cents. Accepts surrounding spaces, a leading `-`, correct thousands commas (`1,234.50`) or none, and up to 2 decimals (`5` = 500, `5.5` = 550). Anything else, or a non-string, throws `RangeError`.
- `formatMoney(cents)` returns `1,234.56`, `-0.05`. A value that is not whole throws `RangeError`.

## src/csv.mjs
- `parseCsvRows(text)` returns `[{ line, record }]`. The first row is the header. `line` is the line in the text (from 1) where that row begins. Fields may be quoted, with doubled quotes, commas and line breaks inside. LF and CRLF both work. A byte order mark at the start and blank lines are ignored.
- A row with a different number of fields throws an `Error` whose message contains `line N` for that row. A quote that is never closed throws an `Error` with `line N` of the line where the quote opened.
- `parseCsv(text)` returns only the records.
- `toCsv(rows, columns)` returns a header and rows, each ended by LF. It quotes a field only if it contains a comma, a quote, CR or LF. `null` and `undefined` become empty.

## src/catalog.mjs
- `loadCatalog(text)` reads CSV with the columns `sku,name,price,tax,stock,low` (any order) and returns a `Map` from sku to `{ sku, name, price, tax, stock, low }`. `price` is cents and not negative; `tax` is a whole percent from 0 to 100; `stock` and `low` are whole and not negative. sku and name are trimmed and not empty; a sku appears once.
- If anything is wrong it throws `CatalogError` (exported, extends `Error`) with `problems`: every problem found, as strings that start with `line N: `. A missing column is one problem for line 1.

## src/pricing.mjs
`priceCart(lines, products, rules = [])`. `lines` is `[{ sku, qty }]`; the same sku twice is added together at its first place. `qty` must be whole and at least 1, or `RangeError`. An unknown sku throws an `Error` naming it. An empty cart throws `RangeError`. Rules:
- `{ type: 'percent', sku, percent }`: that much off the line, rounded half up to a cent.
- `{ type: 'bundle', sku, buy, free }`: in every group of `buy + free` units, `free` units cost nothing.
- `{ type: 'order', over, off }`: `off` cents off the order when the subtotal is at least `over`.

If several line rules fit a line, only the one that saves most counts. If several order rules fit, only the largest `off` counts, and never more than the subtotal. The order discount is shared over the lines in proportion to their value after line discounts, in whole cents: round each share down, then give the cents left over to the lines with the largest remainders, the earlier line first on a tie. Tax is added per line on its final net value, rounded half up.

Returns `{ lines: [{ sku, name, qty, gross, discount, net, tax }], subtotal, orderDiscount, tax, total }`. `discount` holds the line discount and the share; `net = gross - discount`; `subtotal` is after line discounts and before the order discount; `total = subtotal - orderDiscount + tax`. The inputs are never changed.

## src/stock.mjs
`class Stock`, made with `new Stock(products)`; the products are never changed.
- `onHand(sku)`, `available(sku)` (on hand minus reserved). `add(sku, qty)`.
- `reserve(id, lines)`: all lines or none. The same sku twice counts together. Too little throws `StockError` (exported) with `short: [{ sku, wanted, available }]`. An id already reserved throws an `Error`.
- `release(id)` gives the reservation back. `commit(id)` takes it off the stock. An unknown id throws an `Error`.
- `toJSON()` and `Stock.from(json)` keep everything, reservations too, through `JSON.stringify`.

## src/orders.mjs
`class Orders`, made with `new Orders({ products, stock, rules = [], now = () => new Date().toISOString() })`.
- `create(lines)` prices the cart, reserves stock and returns the order `{ id, state: 'new', totals, history: [{ state, at }] }`; `totals` is the result of `priceCart`. Ids are `O-0001`, `O-0002`. If anything fails, nothing is reserved and no id is used up.
- `pay(id)`: new to paid. `ship(id)`: paid to shipped, and commits the stock. `cancel(id)`: new to cancelled, or paid to refunded, and releases the stock. `takeBack(id)`: shipped to returned, and adds the units to the stock.
- Any other step throws `StateError` (exported) with `from` and `action`, and changes nothing. An unknown id throws an `Error`. Every step returns the order and adds to `history`.
- `get(id)` and `list()` (oldest first) return copies: changing them changes nothing inside. `toJSON()` holds the orders; `Orders.from(json, { products, stock, rules, now })` restores them and goes on with the next id.

## src/reports.mjs
- `salesByDay(orders)`: orders now paid or shipped, by the UTC day they were paid: `[{ day: '2026-01-31', orders, total }]`, oldest first.
- `topProducts(orders, n)`: from the same orders, `[{ sku, name, qty, net }]`, by qty, then net, both largest first, then sku.
- `lowStock(products, stock)`: products whose available units are at or under `low`: `[{ sku, name, available, low }]`, by sku.

## src/html.mjs
`renderReport({ title, days, top, low })` returns one complete HTML page: `<html lang="en">`, a `<title>`, one `<h1>` and three tables (sales by day, top products, low stock) with `<th scope="col">`. Money is written with `formatMoney`. All text from data is escaped (`& < > " '`). An empty list shows `Nothing to show` in place of its table.

## bin/shop.mjs
`node bin/shop.mjs --data FILE COMMAND ...`. FILE is one JSON file that holds everything.
- `import FILE.csv` prints `3 products`. Refused if there are orders already.
- `rules FILE.json` stores an array of pricing rules and prints `2 rules`.
- `sell SKUxQTY ...` such as `sell TEAx2 BOXx1` prints `O-0001 12.34` (id and total). A sku may contain `x`; the last `x` before the digits counts.
- `pay ID`, `ship ID`, `cancel ID`, `return ID` print `O-0001 paid` (id and new state).
- `list` prints one line per order: `O-0001 paid 12.34`.
- `report OUT.html` writes the report and prints `Wrote OUT.html`.

Success ends with exit code 0. A failed command prints one plain line to stderr, ends with 1 and leaves FILE exactly as it was. Every catalogue problem is printed on its own line. A missing or unknown command, or no `--data`, prints a usage line to stderr and ends with 2. FILE is replaced safely, so a crash in the middle of writing never leaves half a file.
