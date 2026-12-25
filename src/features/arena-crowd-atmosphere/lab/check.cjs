// The feature in the built game (npm run build first): PASS / FAIL and pictures.
// env: PART=blow / ko (half of it each) / team (a 3v3 of arena-team-modes instead); they can run side by side, ELEMENT (fire), FOE (water), QUALITY (low), PHONE=1 (844x390), UPRIGHT=1 (390x844), TIME (a time of day), OUT=<folder>
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const here = path.resolve(__dirname, '..')
const root = path.resolve(here, '../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
// the stands share the game's own kind of shader: they are known by how many corners they have
const corners = Number(execFileSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `
import { useMap } from '${root}/../src/game/maps.ts'
import { ruinAt } from '${root}/../src/game/ruins.ts'
import { surfaceAt } from '${root}/../src/game/terrain.ts'
import { layBays } from '${here}/rules.ts'
import { buildStands } from '${here}/stands.ts'
useMap('ruined-plain')
console.log(buildStands(layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)).index.count)`]).toString())
const size = env.UPRIGHT ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 880, height: 496 }
const quality = env.QUALITY || 'low'
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE || env.UPRIGHT ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([q, corners]) => {
    // our own clock: frames as long as we say, or none
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    const gl = WebGL2RenderingContext.prototype
    window.gl = { all: 0, made: [], ours: {} }
    const link = gl.linkProgram
    gl.linkProgram = function (p) {
      const text = this.getAttachedShaders(p).map((x) => this.getShaderSource(x)).join('')
      window.gl.made.push({ name: (/#define SHADER_NAME (.*)/.exec(text) || [])[1], ours: /ebcaUp|aPuff/.test(text), text: text.length })
      return link.call(this, p)
    }
    const known = new WeakMap()
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    const whose = (g) => {
      if (!known.has(now)) known.set(now, ['aRobe', 'aCloth', 'aPuff'].find((a) => g.getAttribLocation(now, a) >= 0) || '')
      return known.get(now)
    }
    for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const was = gl[n]
      gl[n] = function (...a) {
        window.gl.all++
        const name = whose(this) || (n === 'drawElements' && a[1] === corners ? 'stands' : '')
        if (name) window.gl.ours[name] = (window.gl.ours[name] || 0) + 1
        return was.apply(this, a)
      }
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  }, [quality, corners])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of `s` seconds; what the last one drew */
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    let last = null
    const f = () => { last = { all: window.gl.all, ...window.gl.ours }; window.gl.all = 0; window.gl.ours = {}; if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; go(last) } }
    requestAnimationFrame(f)
  }), [n, s])
  const ours = ({ all, ...f }) => Object.values(f).reduce((a, b) => a + b, 0)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('nothing in the menu', ours(await frames(2)) === 0)
  await page.evaluate(() => { window.pace = null })
  if (env.PART === 'team') {
    // through the menu, as a player does: the size is asked for when Start is pressed
    await page.evaluate(() => window.__bastions.menuMode('duel'))
    await page.evaluate(() => document.querySelector('.ebq-start').click())
    await page.waitForSelector('.ebtm-card[data-size="3"]', { state: 'attached' })
    await page.evaluate(() => document.querySelector('.ebtm-card[data-size="3"]').click())
  } else await page.evaluate(([e, foe]) => { void window.__bastions.startMode(e, { mode: 'duel', map: 'ruined-plain', duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [env.ELEMENT || 'fire', env.FOE || 'water'])
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
  await page.evaluate((time) => {
    const h = window.__bastions
    if (time) h.timeOfDay(time)
    h.skipIntro()
  }, env.TIME)
  await page.evaluate(() => { window.pace = null })
  await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 100 })
  await page.evaluate((teams) => {
    const h = window.__bastions
    h.skipIntro(); h.stillFoes(999); h.freezeSim(true)
    for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
    if (!teams) h.warpFoe(h.duelInfo().player.x, h.duelInfo().player.z + 2.2)
  }, env.PART === 'team')
  if (env.PART === 'team') {
    const all = () => page.evaluate(() => window.__bastions.fighterSpots())
    const [foe] = await page.evaluate(() => { const h = window.__bastions; const mine = h.snapshot().element; return h.fighterSpots().filter((s) => s.f !== mine) })
    say('six fight', (await all()).length === 5, JSON.stringify(await all()))
    let f = await frames(3)
    say('team duel: nobody was struck yet, three draws', ours(f) === 3, JSON.stringify(f))
    await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
    await page.evaluate((s) => { const h = window.__bastions; h.pinCamera([s.x + 7, 3, s.z - 5], [s.x, 1.2, s.z]); for (let i = 0; i < 8 && h.unit(s.id)?.alive; i++) h.labStrike(s.id, null, false, 400) }, foe)
    f = await frames(5)
    say('one of them falls: dust', (await all()).length === 4 && f.aPuff === 1 && ours(f) === 4, JSON.stringify(f))
    await shot('team')
    say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
    await browser.close()
    server.close()
    process.exit(bad ? 1 : 0)
  }
  let f = await frames(4)
  say('three draws while the air is clear', ours(f) === 3 && !f.aPuff, JSON.stringify(f))
  const before = await page.evaluate(() => window.gl.made.length)
  await shot('play')
  const look = (from, to) => page.evaluate(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
  await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
  const hit = (by) => page.evaluate((k) => { const h = window.__bastions; const { id, maxHp } = h.duelInfo().foe; h.labStrike(id, null, false, maxHp * k) }, by)
  if (env.PART !== 'ko') {
    const p = await page.evaluate(() => window.__bastions.duelInfo().foe)
    await look([p.x + 7, 2.2, p.z - 5], [p.x, 1.2, p.z])
    await hit(0.25)
    f = await frames(5)
    say('a big blow: dust, and never more than five draws', f.aPuff === 1 && ours(f) === 4, JSON.stringify(f))
    await shot('dust-early')
    await frames(5, 0.1)
    await shot('dust-late')
    await look([14, 4.5, 17], [26, 1.5, 24])
    await frames(2)
    await shot('big-blow-near')
  }
  if (env.PART !== 'blow') {
    for (let i = 0; i < 8 && (await page.evaluate(() => window.__bastions.duelInfo().foe.alive)); i++) await hit(0.5)
    await page.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 10 && h.duelInfo().phase === 'fight'; i++) h.advanceSim(0.05) })
    f = await frames(8)
    const d = await page.evaluate(() => window.__bastions.duelInfo())
    say('a knockout', d.wins[0] === 1 && f.aPuff === 1 && ours(f) === 4, JSON.stringify([f, d]))
    await look([14, 4.5, 17], [26, 1.5, 24])
    await frames(6, 0.1)
    await shot('knockout-near')
    await look([0, 9, -14], [22, 1, 26])
    await frames(2)
    await shot('knockout')
  }
  const since = await page.evaluate((n) => window.gl.made.slice(n), before)
  say('nothing of ours was compiled for any of it', !since.some((p) => p.ours), `${since.length} by the game itself`)
  await page.evaluate(() => { window.pace = null; const h = window.__bastions; h.pinCamera(null); h.freezeSim(false); h.pauseAction('quit') })
  await frames(2)
  say('gone with the match', ours(await frames(2)) === 0)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
