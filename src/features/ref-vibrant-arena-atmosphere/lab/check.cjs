// Checks the built game (`npm run build` first): node src/features/ref-vibrant-arena-atmosphere/lab/check.cjs
//   MODE=duel|trial|trial2  FACTION=stone|tide|flame|gale  SIZE=844x390  QUALITY=low|medium|high  ROOT=dist  OUT=<folder for pictures>
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')

const env = process.env
const root = path.resolve(env.ROOT || 'dist')
const mode = env.MODE || 'duel'
const faction = env.FACTION || 'stone'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', what, more)
}

const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})

async function main() {
  await new Promise((go) => server.listen(0, '127.0.0.1', go))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load/.test(m.text()) && errors.push(m.text()))
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // draws of the pieces' own program, fourteen of them to an impact
    window.flown = 0
    const gl = WebGL2RenderingContext.prototype
    const mine = new WeakSet()
    let on = false
    const { shaderSource, attachShader, useProgram, drawArraysInstanced } = gl
    gl.shaderSource = function (s, text) {
      if (/attribute vec4 aSort;/.test(text) && /attribute vec4 aFrom;/.test(text)) mine.add(s)
      return shaderSource.call(this, s, text)
    }
    gl.attachShader = function (p, s) {
      if (mine.has(s)) mine.add(p)
      return attachShader.call(this, p, s)
    }
    gl.useProgram = function (p) {
      on = !!p && mine.has(p)
      return useProgram.call(this, p)
    }
    gl.drawArraysInstanced = function (m, first, count, n) {
      if (on) window.flown = Math.max(window.flown, n / 14)
      return drawArraysInstanced.call(this, m, first, count, n)
    }
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const f = () => (--k > 0 ? requestAnimationFrame(f) : go()); requestAnimationFrame(f) }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${faction}-${width}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  const start = async () => {
    await page.evaluate(([e, m, f, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: f, rounds: 3, standoff: false } }) }, [element[faction], mode, faction === 'flame' ? 'water' : 'fire', map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => { const h = window.__bastions; h.skipIntro(); for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25); h.stillFoes(999) })
    await frames(3)
  }
  const quit = async () => {
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(4)
  }
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  const day = () => page.evaluate(() => ({ hour: window.__bastions.timeOfDay(), clear: document.body.classList.contains('ebva-day'), ...(({ geometries, textures }) => ({ geometries, textures }))(window.__bastions.mapInfo()) }))

  await start()
  let now = await day()
  say('it is day in the arena', now.hour === 'noon' && now.clear, JSON.stringify(now))
  await shot('play')
  const list = () => page.evaluate(() => window.__bastions.programList().map((p) => (typeof p === 'string' ? p : JSON.stringify(p))))
  const programs = async () => (await list()).length
  const had = new Set(await list())
  if (env.LIST) fs.writeFileSync(env.LIST, [...(await list())].sort().join('\n'))
  const p0 = await programs()
  const b0 = await buttons()
  await page.evaluate(() => { window.flown = 0 })
  await frames(2)
  say('nothing is drawn while nothing lands', (await page.evaluate(() => window.flown)) === 0)
  // the player's strongest move that comes down, in each element
  const move = { stone: 'seismic-slam', tide: 'maelstrom', flame: 'ball-lightning', gale: 'downburst' }[faction]
  // (a round holds both where they stand until it has begun: asked for until it goes)
  await page.evaluate((m) => { const h = window.__bastions; for (let i = 0; i < 60 && !h.trial2Info().me.move; i++) { h.trial2Force('me', m, true); h.advanceSim(0.1) } }, move)
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.flown)); i++) {
    await page.evaluate(() => window.__bastions.advanceSim(0.1))
    await frames(1)
  }
  await shot('impact')
  say('a heavy skill throws up its ring and pieces', (await page.evaluate(() => window.flown)) > 0, `${move}: ${await page.evaluate(() => window.flown)}`)
  say('no program made by it', (await programs()) === p0, `${p0} -> ${await programs()} ${(await list()).filter((p) => !had.has(p)).join(' ').slice(0, 300)}`)
  // (a picture tells the clock at most a tenth of a second, so a slow renderer needs a good dozen of them)
  let gone = false
  for (let i = 0; i < 8 && !gone; i++) {
    await frames(5)
    await page.evaluate(() => { window.flown = 0 })
    await frames(2)
    gone = (await page.evaluate(() => window.flown)) === 0
  }
  say('and they are gone again', gone)
  say('no button added', (await buttons()) === b0)
  await quit()
  now = await day()
  say('the hour is given back', now.hour === { duel: 'gold', trial: 'noon', trial2: 'canyon' }[mode] && !now.clear, JSON.stringify(now))
  await start()
  await quit()
  const again = await day()
  say('a second match leaves nothing more on the card', again.geometries - now.geometries < 12 && again.textures - now.textures < 6, JSON.stringify(again))
  say('no error', !errors.length, errors.join(' | ').slice(0, 400))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
}
main().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
