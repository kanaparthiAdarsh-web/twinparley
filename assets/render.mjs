// Turns film.html into film.mp4, film.gif and film-still.png. Needs Chrome and ffmpeg.
// node assets/render.mjs            the whole film
// node assets/render.mjs 5.2 8.6    only these moments, as PNG files in the temp folder
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const FPS = 30, here = import.meta.dirname, at = name => join(here, name)
const chrome = process.env.CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync)
if (!chrome) throw Error('Chrome not found. Set CHROME to its path.')
const home = mkdtempSync(join(tmpdir(), 'film-')), wait = ms => new Promise(r => setTimeout(r, ms))
const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--hide-scrollbars', '--window-size=1280,720', pathToFileURL(at('film.html')).href], { stdio: 'ignore' })
try {
  let port
  for (let i = 0; i < 100 && !port; i++) { await wait(100); try { port = readFileSync(join(home, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  let id = 0
  ws.onmessage = m => { const r = JSON.parse(m.data); waiting.get(r.id)?.(r); waiting.delete(r.id) }
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, r => r.error ? no(Error(r.error.message)) : ok(r.result)); ws.send(JSON.stringify({ id, method, params })) })
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
  const run = async expression => { const r = await send('Runtime.evaluate', { expression }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description); return r.result.value }
  const shot = async (t, format = 'png') => { await run(`draw(${t})`); return Buffer.from((await send('Page.captureScreenshot', { format, ...(format === 'jpeg' && { quality: 95 }) })).data, 'base64') }
  const moments = process.argv.slice(2)
  if (moments.length) for (const t of moments) { const f = join(tmpdir(), `film-${t}.png`); writeFileSync(f, await shot(+t)); console.log(f) }
  else {
    const video = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', at('film.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise((ok, no) => video.on('close', c => c ? no(Error('ffmpeg failed')) : ok()))
    const frames = FPS * await run('LENGTH')
    for (let i = 0; i < frames; i++) if (!video.stdin.write(await shot(i / FPS, 'jpeg'))) await new Promise(r => video.stdin.once('drain', r))
    video.stdin.end(); await done
    writeFileSync(at('film-still.png'), await shot(26.5))
    const gif = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', at('film.mp4'), '-vf', 'fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', at('film.gif')], { stdio: 'inherit' })
    if (gif.status) throw Error('The GIF failed')
  }
  await send('Browser.close').catch(() => {})
} finally { browser.kill(); await wait(500); try { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
