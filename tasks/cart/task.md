Write `index.mjs` exporting `checkout(items, { coupons = [], taxPercent = 0 } = {})`. All money is whole cents.

`items` are `{ id, price, qty, taxFree }`. `taxFree` is optional. Return `{ lines, subtotal, discount, tax, total }`, where `lines` has one `{ id, gross, discount, net, tax }` per item, in the same order, and `gross` is `price * qty`.

Coupons are applied one after another in the given order, each to what is left after the ones before it:
- `{ type: 'percent', value, id }`: `value` percent off. With `id`, only that item; without it, the whole cart. The amount is rounded to the nearest cent, half up, once per coupon (not per line).
- `{ type: 'fixed', value, id }`: `value` cents off, with the same meaning of `id`, never more than what is left.
- A coupon whose `id` is not in the cart does nothing.

A whole-cart coupon is shared between lines in proportion to what is left on each line. Give each line the rounded-down share, then hand out the missing cents one each to the lines with the largest lost fraction; on a tie, the earlier line first. No line may go below 0.

Tax is worked out per line on `net`, rounded to the nearest cent, half up. `taxFree` lines have 0 tax. `subtotal`, `discount` and `tax` are the sums of the lines, and `total` is `subtotal - discount + tax`.

Throw `RangeError` if a price, quantity or fixed value is not a whole number of 0 or more, or if a percent coupon is outside 0 to 100. Percentages, including `taxPercent`, may have decimals such as 8.25 and must be exact for up to 2 decimals. Do not change the input. Use no packages.
