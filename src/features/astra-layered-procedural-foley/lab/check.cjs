// The Foley in the running game (a dev server first: `npm run dev`, or PORT for another): PASS / FAIL with numbers.
// PART=match (a Duel: falls a second against the cadence at a walk, a jog and a sprint; the cloth by gait; a move's
// whoosh; mute) or PART=city (the walkable base: the hero's relaxed walk and its sprint). Frames are stepped by hand.
// env: PORT (47321), PART (match), EL (water)
const { chromium } = require('playwright')
const { env } = process
const part = env.PART || 'match'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part}: ${what}`, typeof more === 'string' ? more : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
    // every AudioContext the page opens is counted: the game's one, and none of ours
    const AC = window.AudioContext
    window.__contexts = 0
    window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__contexts++ } }
  })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.foley = (await import('/src/features/astra-layered-procedural-foley/register.ts')).default })
  const info = () => page.evaluate(() => window.foley.now.info())
  say('nothing is made before a tap', (await info()).sound?.baked === 0 && (await page.evaluate(() => window.__contexts)) === 0, await info())
  await page.touchscreen.tap(5, 5) // (sound wants a touch)
  await page.waitForFunction(() => window.__bastions.audioDebug().ctxState === 'running', null, { polling: 100 })

  if (part === 'match') {
    await page.evaluate((el) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }), env.EL || 'water')
    await page.waitForFunction(() => window.__bastions.duelInfo().active, null, { polling: 200 })
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.skipIntro())
    await page.waitForFunction(() => window.__bastions.state === 'play' && !window.__bastions.flow().countdown, null, { polling: 100 })
    await page.waitForFunction(() => window.foley.now.info().ready, null, { polling: 100 })
    const rows = await page.evaluate(() => {
      const h = window.__bastions
      const f = window.foley
      h.filmLook(true)
      h.stillFoes?.(60)
      const run = (s, hz) => { for (let i = 0; i < s * hz; i++) { h.playOut(1 / hz, 1 / hz); f.update(null, 1 / hz) } }
      run(1, 60)
      const out = []
      for (const [name, forward, sprint, hz] of [['walk', 0.3, false, 60], ['jog', 0.75, false, 60], ['run', 1, false, 60], ['sprint', 1, true, 60], ['sprint', 1, true, 30]]) {
        h.warp(0, -40)
        h.hold({ forward, sprint })
        run(1.2, hz)
        const a = f.now.info()
        let way = 0
        let q = h.snapshot().player
        let rustle = 0
        for (let i = 0; i < 12; i++) { run(0.25, hz); const n = h.snapshot().player; way += Math.hypot(n.x - q.x, n.z - q.z); q = n; rustle += f.now.info().ear.rustle / 12 }
        const b = f.now.info()
        out.push({ name, hz, speed: +(way / 3).toFixed(2), falls: +((b.made.steps - a.made.steps) / 3).toFixed(2), toes: +((b.made.toes - a.made.toes) / 3).toFixed(2), heard: +((b.sound.played - a.sound.played) / 3).toFixed(1), rustle: +rustle.toFixed(3), ground: b.ground })
      }
      h.hold({})
      run(1.5, 60)
      const still = f.now.info()
      run(2, 60)
      const after = f.now.info()
      out.push({ name: 'standing', falls: after.made.steps - still.made.steps, rustle: after.ear.rustle, looping: after.looping })
      h.filmLook(false)
      return out
    })
    for (const r of rows.slice(0, 5)) {
      // a person's falls a second at that speed (both feet), as in combat-hit-feel-audio-polish's steps.ts
      const v = Math.max(0.6, r.speed)
      const cadence = 2 / ((v + 1.35) / (1.85 * v))
      say(`${r.name} at ${r.hz} frames: a fall heard for each foot that comes down`, r.falls >= 1.2 && r.falls <= 5.2 && Math.abs(r.falls - cadence) < cadence * 0.45, { ...r, cadence: +cadence.toFixed(2) })
    }
    say('the cloth rustles more the faster the limbs go', rows[3].rustle > rows[0].rustle, rows.map((r) => [r.name, r.rustle]))
    say('standing still: no falls, the cloth settles', rows[5].falls === 0 && rows[5].rustle < 0.05, rows[5])
    // a move: whatever its key does, the game's sound of it is under ours
    const cast = await page.evaluate(async () => {
      const h = window.__bastions
      const f = window.foley
      const a = f.now.info().made.casts
      for (const k of ['Digit1', 'Digit2', 'Digit3']) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: k, key: k.slice(-1), bubbles: true }))
        document.dispatchEvent(new KeyboardEvent('keydown', { code: k, key: k.slice(-1), bubbles: true }))
        await new Promise((go) => setTimeout(go, 120))
        window.dispatchEvent(new KeyboardEvent('keyup', { code: k, key: k.slice(-1), bubbles: true }))
        document.dispatchEvent(new KeyboardEvent('keyup', { code: k, key: k.slice(-1), bubbles: true }))
        await new Promise((go) => setTimeout(go, 1400))
      }
      return { casts: f.now.info().made.casts - a, sounds: Object.entries(h.mixInfo().sounds).filter(([k]) => k.startsWith('el:') && k.endsWith('/me')) }
    })
    say('a move the player throws gets its whoosh', cast.casts >= 1 || cast.sounds.length === 0, cast)
    const muted = await page.evaluate(() => {
      const h = window.__bastions
      const f = window.foley
      document.getElementById('mute')?.click()
      const m = h.audioDebug().muted
      const a = f.now.info().sound.played
      h.filmLook(true)
      h.warp(0, -40)
      h.hold({ forward: 1 })
      for (let i = 0; i < 120; i++) { h.playOut(1 / 60, 1 / 60); f.update(null, 1 / 60) }
      h.hold({})
      h.filmLook(false)
      const b = f.now.info()
      document.getElementById('mute')?.click()
      return { muted: m, played: b.sound.played - a, held: b.sound.muted }
    })
    say('under mute nothing of ours is started', !muted.muted || muted.played === 0, muted)
  }

  if (part === 'city') {
    await page.evaluate(() => document.querySelector('[data-act="modes"]')?.click())
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    await page.waitForFunction(() => window.foley.now.info().ready, null, { polling: 100 })
    const walk = async (name, keys) => {
      for (const k of keys) await page.keyboard.down(k)
      const r = await page.evaluate((n) => {
        const b = window.__bastions
        const f = window.foley
        const step = () => { b.cityRun(1 / 30 - 1e-6, true); f.update(null, 1 / 30) }
        for (let i = 0; i < 45; i++) step()
        const a = f.now.info()
        const p0 = b.cityInfo().at
        for (let i = 0; i < 90; i++) step()
        const p1 = b.cityInfo().at
        const c = f.now.info()
        return { name: n, speed: +(Math.hypot(p1.x - p0.x, p1.z - p0.z) / 3).toFixed(2), falls: +((c.made.steps - a.made.steps) / 3).toFixed(2), toes: +((c.made.toes - a.made.toes) / 3).toFixed(2), rustle: c.ear.rustle, ground: c.ground, live: c.live, body: c.body }
      }, name)
      for (const k of keys) await page.keyboard.up(k)
      return r
    }
    const w = await walk('walk', ['KeyW'])
    const s = await walk('sprint', ['KeyW', 'ShiftLeft'])
    for (const r of [w, s]) {
      const v = Math.max(0.6, r.speed)
      const cadence = 2 / ((v + 1.35) / (1.85 * v))
      say(`base ${r.name}: the hero's falls are heard`, r.body && r.live && r.speed > 0.5 && Math.abs(r.falls - cadence) < cadence * 0.45, { ...r, cadence: +cadence.toFixed(2) })
    }
  }

  const contexts = await page.evaluate(() => window.__contexts)
  say('one AudioContext on the page, the game\'s', contexts === 1, { contexts })
  const own = errors.filter((e) => /foley/i.test(e))
  say('no errors of ours', own.length === 0, own)
  console.log(JSON.stringify({ final: await info() }))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
