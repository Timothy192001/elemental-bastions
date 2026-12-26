// The reactions in the built game (npm run build first), as they come of themselves in a fight: PASS / FAIL and pictures.
// env: PART (duel | attack | defend | raid), EL / FOE (tide / flame: factions; the raid's foe is its own), WANT (steam: the kind
// waited for), SIZE (844x390; 390x844), QUALITY (medium), CALM=1 (Reduce motion),
// BARE=1 (pictures without the HUD), OUT=<folder for pictures>, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const part = env.PART || 'duel'
const [el, foe, want] = [env.EL || 'tide', env.FOE || 'flame', env.WANT || 'steam']
const ELEMENT = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const [up, back] = want === 'mud' ? [5.5, 5] : [3.2, 8]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const name = `${part}-${el}-${want}-${width}x${height}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || (/THREE\.WebGL(Program|Renderer)/.test(m.text()) && !/KHR_parallel/.test(m.text()))) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([el, quality, reduceMotion]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + el + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality, ...(reduceMotion ? { reduceMotion } : {}) }))
    // our own clock, and frames that are worked out but not drawn while a check only waits (`blind`)
    const raf = window.requestAnimationFrame.bind(window)
    let [at, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => { if (now !== was) at = window.pace === null ? Math.max(at, now) : at + window.pace; was = now; go(at) })
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const own = WebGL2RenderingContext.prototype[n]
      WebGL2RenderingContext.prototype[n] = function (...a) { if (!window.blind) own.apply(this, a) }
    }
    // (three.js tells whoever listens here of every scene it makes)
    window.scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.scenes.push(e.detail) })
    window.calls = window.pictures = 0
    // what lies there now: the zones by kind, where the newest is, and whether it is drawn
    window.zones = () => {
      let puffs = null, mud = null
      for (const s of window.scenes) s.traverse((o) => { if (o.name === 'terrain-reaction-puffs') puffs = o; if (o.name === 'terrain-reaction-mud') mud = o })
      if (!puffs) return null
      for (const o of [puffs, mud]) if (!o.told) {
        o.told = true
        o.onAfterRender = () => void window.calls++
        let top = o
        while (top.parent) top = top.parent
        const own = top.onAfterRender
        if (o === puffs) top.onAfterRender = function (...a) { window.pictures++; own.apply(this, a) }
      }
      const { aHome, aPuff } = puffs.geometry.attributes
      const each = aPuff.count / mud.count
      const all = []
      for (let k = 0; k < mud.count; k++) if (aPuff.getY(k * each)) all.push({ kind: ['steam', 'squall', 'wildfire', 'mud'][aPuff.getZ(k * each)], born: aPuff.getX(k * each), x: aHome.getX(k * each), y: aHome.getY(k * each), z: aHome.getZ(k * each) })
      all.sort((a, b) => b.born - a.born)
      return { on: puffs.visible || mud.visible, all }
    }
  }, [el, env.QUALITY || 'medium', !!env.CALM])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const zones = () => page.evaluate(() => window.zones())
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${name}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.id || b.className.split(' ')[0]))
  const ours = () => page.evaluate(() => (window.__bastions.programList?.() ?? []).filter((p) => /terrain-reaction/.test(JSON.stringify(p))).length)
  say('nothing in the menu', !(await zones()))

  // one step of the fight, without a picture / with one
  let step
  let look
  if (part === 'raid') {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready ?? window.__bastions.cityInfo(), null, { polling: 300 })
    await frames(3)
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 300 })
    await frames(5)
    await page.evaluate(() => { const r = window.__bastions.cityRaid(); r.walls.give('man-cannons'); r.raid.sound() })
    step = async (s) => {
      await page.evaluate(() => { [window.blind, window.pace] = [true, 50] })
      await frames(Math.round(s / 0.05))
      await page.evaluate(() => { [window.blind, window.pace] = [false, 1] })
    }
    look = (z, up, back) => page.evaluate(([z, u, b]) => { window.pace = 1; window.__bastions.cityView([z.x - 1, z.y + u, z.z - b], [z.x, z.y + 0.8, z.z]) }, [z, up, back])
  } else {
    if (part === 'duel') {
      await page.evaluate(([e, f]) => { void window.__bastions.startMode(e, { mode: 'duel', map: 'ruined-plain', difficulty: 'shogun', duel: { foe: f, rounds: 3, standoff: false, dojo: null } }) }, [ELEMENT[el], ELEMENT[foe]])
      await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
      await page.evaluate(() => window.__bastions.skipIntro())
      await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 100 })
    } else {
      await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', el, foe])
      await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
      await page.waitForFunction(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' }, null, { polling: 300 })
    }
    // (the game's own loop stands still: it moves only when we say)
    await page.evaluate(() => window.__bastions.freezeSim(true))
    await frames(3)
    step = (s) => page.evaluate((s) => window.__bastions.advanceSim(s), s)
    look = (z, up, back) => page.evaluate(([z, u, b]) => window.__bastions.pinCamera([z.x - 2, z.y + u, z.z - b], [z.x, z.y + 0.8, z.z]), [z, up, back])
  }
  let v = await zones()
  say('there before the first meeting, and nothing drawn', v && !v.on && !v.all.length, JSON.stringify(v))
  const [b0, p0] = [await buttons(), await ours()]

  if (part === 'attack' || part === 'defend') {
    // (an army waits for its order: the Orders drawer, Charge)
    await step(2)
    for (const k of ['o', '1']) {
      await page.keyboard.press(k)
      await frames(2)
    }
  }
  // the fight goes on, not drawn, until the wanted kind comes of itself; and the player throws at the foe
  const kinds = new Set()
  let z = null
  let t = 0
  while (!z && t < 150) {
    const r = await page.evaluate(async ([part, want]) => {
      const h = window.__bastions
      const seen = new Set()
      const press = (type, k) => window.dispatchEvent(new KeyboardEvent(type, { key: k, code: `Digit${k}`, bubbles: true }))
      const raid = part === 'raid'
      const next = () => new Promise((go) => requestAnimationFrame(go))
      if (raid) [window.blind, window.pace] = [true, 50]
      else h.filmLook(true)
      let ran = 0
      const end = performance.now() + 4000
      let found = null
      while (!found && performance.now() < end) {
        if (raid) {
          await next()
          ran += 0.05
        } else {
          {
            h.setHealth(1)
            if (part === 'duel') h.healFoes()
            else if ((window.turn ?? 0) % 8 === 0) {
              // in among the foes
              const m = h.siegeMatch()
              const t = m.stage !== 'closed' && m.heroTargets(part === 'defend' ? 'defender' : 'attacker').find((q) => !q.thing)
              if (t) h.warp(t.x, t.z + (part === 'defend' ? 3 : -3))
            }
            const k = String(1 + ((window.turn = (window.turn ?? 0) + 1) >> 2) % 5)
            if (window.turn % 4 === 0) press('keydown', k)
            if (window.turn % 4 === 2) press('keyup', k)
          }
          const did = h.advanceSim(0.2)
          if (!did) break
          ran += did
        }
        const { all } = window.zones()
        for (const q of all) seen.add(q.kind)
        if (all[0]?.kind === want) found = all[0]
      }
      if (raid) [window.blind, window.pace] = [false, 0]
      else h.filmLook(false)
      return { ran, found, seen: [...seen] }
    }, [part, want])
    if (!r.ran) break
    t += r.ran
    for (const k of r.seen) kinds.add(k)
    z = r.found
    await frames(1)
  }
  say(`${want} comes of itself`, !!z, `after ${t.toFixed(1)} s; seen: ${[...kinds].join(' ')}; ${await page.evaluate(() => window.__bastions.state)}`)
  if (z) {
    if (part === 'duel') { await frames(2); await shot('screen') }
    if (env.BARE) await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important } #hud canvas { visibility: hidden !important }' })
    await look(z, up, back)
    await frames(2)
    await shot('early')
    const on = await page.evaluate(() => { window.calls = window.pictures = 0; return window.zones().on })
    await frames(1)
    const [c, n] = await page.evaluate(() => [window.calls, window.pictures])
    say('drawn, in two calls a picture at most', on && c >= n && c <= n * 2 && n > 0, `${c} calls in ${n} pictures`)
    await step(want === 'wildfire' ? 0.2 : 0.8)
    if (part === 'raid') await look(z, up, back)
    await frames(2)
    await shot('later')
    // (the city's own renderer has no hook that lists its programs)
    if (part !== 'raid') say('no program of ours is made in the fight', p0 === 2 && (await ours()) === 2, `${p0} -> ${await ours()}`)
  }
  const more = (await buttons()).filter((b) => !b0.includes(b))
  say('no new button of ours', !more.some((b) => /terrain|reaction/.test(b)), more.join(' '))
  await page.evaluate(() => { window.pace = null })
  if (part === 'raid') await page.evaluate(() => window.__bastions.cityDefend(false))
  else await page.evaluate(() => { window.__bastions.freezeSim(false); window.__bastions.pauseAction('quit') })
  await frames(6)
  say('gone with the fight', !(await zones()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
