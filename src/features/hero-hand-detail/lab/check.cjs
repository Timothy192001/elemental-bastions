// The hero's hands in the running game (`npm run dev` freshly started). PASS / FAIL.
// env: PORT (47321), PART=city|duel, FACTION (flame), OUT=<folder> (pictures), PHONE=1 (844x390 touch)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'flame'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const part = env.PART || 'city'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part} ${faction}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = env.PHONE ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 800, height: 500 } }
  const page = await (await browser.newContext({ serviceWorkers: 'block', ...phone })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load/.test(m.text())) || /hero hands|THREE\.WebGLProgram|switched off/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.hh = (await import('/src/features/hero-hand-detail/register.ts')).default })
  await page.evaluate(() => {
    window.figure = () => { let o = [...window.hh.worn.values()][0].hands.root; while (o.parent && !o.parent.isScene) o = o.parent; return o }
  })
  const worn = () => page.evaluate(() => [...window.hh.worn.values()].map((w) => ({ ...w.hands.info() })))
  /** A picture of the left hand from the front, and of the whole hero. */
  const spot = (far) => page.evaluate((far) => {
    const { hands } = [...window.hh.worn.values()][0]
    const h = hands.animator.hands.find((x) => x.side === 'l').hand
    const e = h.matrixWorld.elements
    const p = window.figure()
    const yaw = p.rotation.y + 0.75
    const to = far > 1.5 ? [p.position.x, p.position.y + 1, p.position.z] : [e[12], e[13] - 0.05, e[14]]
    return [[to[0] + Math.sin(yaw) * far, to[1] + 0.12, to[2] + Math.cos(yaw) * far], to]
  }, far)
  const save = async (name) => {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${part}-${faction}-${name}.jpg`, type: 'jpeg', quality: 88 })
  }

  if (part === 'city') {
    const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
    await page.evaluate(() => document.querySelector('[data-act="modes"]')?.click())
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    await run(1)
    const [w, ...more] = await worn()
    say('the hero of the walk has them, and nobody else', !!w && !more.length && w.faction === faction, JSON.stringify(w))
    say('skin and wraps are on', w?.skins === 1 && w.wraps)
    say('at ease the fingers rest', w?.state === 'rest' && w.weight > 0.95)
    if (env.OUT) for (const [n, far] of [['hand', 0.75], ['whole', 3]]) {
      const [from, to] = await spot(far)
      await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
      await run(0.03, true)
      await save(n)
    }
    await page.evaluate(() => window.__bastions.cityView(null))
    await page.keyboard.down('w')
    await run(0.6)
    say('on the way they swing half closed', ['walk', 'run'].includes((await worn())[0]?.state), (await worn())[0]?.state)
    await page.keyboard.up('w')
    await page.evaluate(() => window.__bastions.closeCity())
    await page.waitForFunction(() => window.hh.worn.size === 0, null, { polling: 100, timeout: 20000 }).catch(() => undefined)
    say('gone with the city', !(await worn()).length)
  } else {
    await page.evaluate((el) => window.__bastions.startMode(el, { mode: 'trial2', duel: { foe: el === 'earth' ? 'water' : 'earth', practice: true } }), element)
    await page.evaluate(() => { const b = window.__bastions; b.skipIntro(); b.trial2Hold(true); b.advanceSim(0.5) })
    const drawn = (s) => page.evaluate(async (s) => {
      // (bodies move in drawn frames only)
      const until = performance.now() + s * 1000
      while (performance.now() < until) await new Promise((r) => requestAnimationFrame(r))
    }, s)
    await drawn(1.2)
    const w = await worn()
    const me = await page.evaluate(() => { const p = window.hh.worn.size && window.figure().position; const f = window.__bastions.fighterSpots(); return p && f.every((x) => Math.hypot(x.x - p.x, x.z - p.z) > 0.3) })
    say('the player has them and the foe has not', w.length === 1 && me && w[0].faction === faction, JSON.stringify(w[0]))
    /** The state seen most while something is held, for a moment. */
    const seen = async (what, s = 1.6) => page.evaluate(async ([what, s]) => {
      const b = window.__bastions
      const got = {}
      if (what.move) b.trial2Force('me', what.move)
      else b.hold(what)
      const until = performance.now() + s * 1000
      while (performance.now() < until) {
        await new Promise((r) => requestAnimationFrame(r))
        const i = [...window.hh.worn.values()][0]?.hands.info()
        if (i) got[i.state] = (got[i.state] ?? 0) + 1
      }
      b.hold({})
      return got
    }, [what, s])
    const programs = () => page.evaluate(() => window.__bastions.programList().length)
    const block = await seen({ block: true })
    say('Block closes them', block.fist > 0, JSON.stringify(block))
    if (env.OUT) {
      await page.evaluate(() => window.__bastions.hold({ block: true }))
      await drawn(1)
      for (const [n, far] of [['guard-hand', 0.8], ['guard', 3]]) {
        const [from, to] = await spot(far)
        await page.evaluate(([a, b]) => { window.__bastions.pinCamera([a[0], 1.3, a[2]], [b[0], 1.25, b[2]]) }, [from, to])
        await drawn(0.5)
        await save(n)
      }
      await page.evaluate(() => { window.__bastions.hold({}); window.__bastions.pinCamera(null) })
    }
    await drawn(0.8)
    const blow = await seen({ attack: true })
    say('blows are struck with the fist', blow.fist > 0, JSON.stringify(blow))
    await drawn(1.2)
    const before = await programs()
    const ids = { fire: 'fire-wall', air: 'air-wall', earth: 'stone-wall', water: 'water-wall' }
    const cast = await seen({ move: ids[element] }, 2)
    say('an element is worked with open hands', cast.cast > 0, JSON.stringify(cast))
    console.log('programs', before, await programs())
    // off and on again, in the middle of a match
    const off = await page.evaluate(async () => {
      const [w] = [...window.hh.worn.values()]
      const mats = new Set()
      const { root } = w.hands
      root.traverse((o) => o.material?.name === 'skin' && mats.add(o.material))
      const wraps = () => { let n = 0; root.traverse((o) => { if (o.name === 'hero_wrist_wraps') n++ }); return n }
      const had = [wraps(), [...mats].every((m) => /hero-hands/.test(m.customProgramCacheKey()))]
      return { had, wraps }.had
    })
    say('wraps and skin are on the body', off[0] === 1 && off[1])
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await page.waitForFunction(() => window.hh.worn.size === 0, null, { polling: 200, timeout: 20000 }).catch(() => undefined)
    say('gone after the match', !(await worn()).length)
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
