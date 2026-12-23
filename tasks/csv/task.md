Write `index.mjs` exporting `parseCsv(text)`. It returns an array of rows; each row is an array of strings.

- Fields are separated by commas. Rows end with LF or CRLF.
- A field that starts with a double quote is quoted: it may contain commas, line breaks and `""`, which means one `"`. Line breaks inside quotes are kept exactly as written.
- A double quote inside a field that did not start with one is an ordinary character.
- Spaces are kept.
- A line break at the very end of the text does not add a row. An empty line anywhere else is a row with one empty field.
- An empty text gives `[]`. A byte order mark (U+FEFF) at the start is ignored.
- Throw `SyntaxError` if a quoted field is never closed, or if anything other than a comma or a row end follows its closing quote.

Use no packages.
