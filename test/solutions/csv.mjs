export function parseCsv(text) {
  if (text[0] === '\uFEFF') text = text.slice(1)
  const rows = []
  let i = 0
  while (i < text.length) {
    const row = []
    for (;;) {
      let v = ''
      if (text[i] === '"') {
        for (i++; ;) {
          const q = text.indexOf('"', i)
          if (q < 0) throw new SyntaxError('quoted field is never closed')
          v += text.slice(i, q)
          i = q + 1
          if (text[i] !== '"') break
          v += '"'; i++
        }
        if (i < text.length && text[i] !== ',' && text[i] !== '\n' && !(text[i] === '\r' && text[i + 1] === '\n')) throw new SyntaxError('text after closing quote')
      } else {
        const s = i
        while (i < text.length && text[i] !== ',' && text[i] !== '\n' && !(text[i] === '\r' && text[i + 1] === '\n')) i++
        v = text.slice(s, i)
      }
      row.push(v)
      if (text[i] !== ',') break
      i++
    }
    if (text[i] === '\r') i++
    i++
    rows.push(row)
  }
  return rows
}
