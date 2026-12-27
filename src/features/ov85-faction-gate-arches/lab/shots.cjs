// The arenas' faction gates in the built game (npm run build first): PASS / FAIL, what they cost, and pictures.
//   node src/features/ov85-faction-gate-arches/lab/shots.cjs
// env: MODE=duel|trial|trial2, SIZE=844x390 (the page), QUALITY=low|medium|high, TIME=<an hour>, ROOT=dist, OUT=<folder for
// pictures>, VIEWS=play,stone,tide,flame,gale,near-<faction>,above (default all), QUICK=1: no second match, BARE=1: a build without the gates, only counted
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { pathToFileURL } = require('url')

const env = process.env
const root = path.resolve(env.ROOT || 'dist')
const mode = env.MODE || 'duel'
const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const bare = env.BARE === '1'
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
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load/.test(m.text()) && errors.push(m.text().slice(0, 600)))
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    // every draw of a frame, and the gates' own among them
    const gl = WebGL2RenderingContext.prototype
    window.gl = { all: 0, tris: 0, ours: 0, made: 0 }
    const known = new WeakSet()
    let now = null
    const { linkProgram, useProgram } = gl
    gl.linkProgram = function (p) {
      if (this.getAttachedShaders(p).some((s) => /vGateAt/.test(this.getShaderSource(s)))) { known.add(p); window.gl.made++ }
      return linkProgram.call(this, p)
    }
    gl.useProgram = function (p) { now = p; return useProgram.call(this, p) }
    for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const was = gl[n]
      gl[n] = function (...a) {
        window.gl.all++
        window.gl.tris += ((n.startsWith('drawArrays') ? a[2] : a[1]) / 3) * (n.endsWith('Instanced') ? a[a.length - 1] : 1)
        if (now && known.has(now)) window.gl.ours++
        return was.apply(this, a)
      }
    }
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const f = () => (--k > 0 ? requestAnimationFrame(f) : go()); requestAnimationFrame(f) }), n)
  /** what the next whole frame draws */
  const count = () => page.evaluate(() => new Promise((go) => requestAnimationFrame(() => {
    Object.assign(window.gl, { all: 0, tris: 0, ours: 0 })
    requestAnimationFrame(() => go({ all: window.gl.all, tris: Math.round(window.gl.tris), ours: window.gl.ours }))
  })))
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${env.QUALITY || 'low'}-${width}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  const start = async () => {
    await page.evaluate(([m, map]) => { void window.__bastions.startMode('earth', { mode: m, map, duel: { foe: 'fire', rounds: 3, standoff: false } }) }, [mode, map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate((time) => { const h = window.__bastions; if (time) h.timeOfDay(time); h.skipIntro(); for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25); h.stillFoes(999) }, env.TIME)
    await frames(4)
  }
  const quit = async () => {
    await page.evaluate(() => { window.__bastions.pinCamera(null); window.__bastions.pauseAction('quit') })
    await frames(4)
  }
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  const memory = () => page.evaluate(() => (({ geometries, textures }) => ({ geometries, textures }))(window.__bastions.mapInfo()))

  say('nothing of ours in the menu', (await count()).ours === 0)
  await start()
  const made = await page.evaluate(() => window.gl.made)
  if (!bare) say('one program, made behind the loading screen', made === 1, String(made))
  const b0 = await buttons()
  const wanted = (env.VIEWS || 'play,stone,tide,flame,gale,near-stone,near-tide,near-flame,near-gale,above').split(',')
  // (from the middle of the fight, at the height of the game's own camera)
  const sites = JSON.parse(execFileSync(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
    `const { useMap, currentMap } = await import(${JSON.stringify(pathToFileURL(path.resolve('src/game/maps.ts')))}); const { gateSites } = await import(${JSON.stringify(pathToFileURL(path.resolve(__dirname, '../plan.ts')))}); useMap('${map}'); console.log(JSON.stringify(gateSites(currentMap())))`]).toString())
  console.log('SITES', sites.map((s) => `${s.faction} ${s.a.toFixed(2)} rad ${s.out} m`).join(' | '))
  const names = sites.map((s) => s.faction)
  const at = (name, from, high, eye = 3) => {
    const { a, out } = sites.find((s) => s.faction === name)
    return [[Math.sin(a) * (from < 0 ? out + from : from), eye, Math.cos(a) * (from < 0 ? out + from : from)], [Math.sin(a) * out, high, Math.cos(a) * out]]
  }
  const views = {
    ...Object.fromEntries(names.map((k) => [k, at(k, mode === 'trial2' ? 12 : 4, mode === 'trial2' ? 9 : 7)])),
    ...Object.fromEntries(names.map((k) => [`near-${k}`, at(k, { duel: -18, trial: -20, trial2: -26 }[mode], { duel: 6.5, trial: 8, trial2: 11 }[mode], 2.6)])),
    above: [[-52, 40, -44], [6, 0, 6]],
  }
  const cost = []
  for (const v of wanted) {
    if (v !== 'play') {
      await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
      await page.evaluate(([a, b]) => window.__bastions.pinCamera(a, b), views[v])
    }
    await frames(8)
    const c = await count()
    cost.push(`${v} ${c.all} draws ${c.tris} tris (${c.ours} ours)`)
    if (!bare && v !== 'play') say(`${v}: at most four draws of ours`, c.ours > 0 && c.ours <= 4, String(c.ours))
    await shot(v)
  }
  console.log('COST', cost.join(' | '))
  say('nothing compiled in the fight', (await page.evaluate(() => window.gl.made)) === made)
  say('no button added in the fight', (await buttons()) === b0)
  await quit()
  say('gone with the match', (await count()).ours === 0)
  if (env.QUICK !== '1') {
    const once = await memory()
    await start()
    await quit()
    const twice = await memory()
    say('a second match leaves nothing more behind', twice.geometries - once.geometries < 12 && twice.textures - once.textures < 6, `${JSON.stringify(once)} -> ${JSON.stringify(twice)}`)
  }
  say('no error', !errors.length, [...new Set(errors)].join(' | ').slice(0, 500))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
}
main().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
