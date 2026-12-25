// The hero's cloth in the running game (`npm run dev` first): in the city it is on, moves with a run and a turn and comes
// off without a trace; in a match only the player wears it, and nothing compiles once the loading screen is gone. PASS / FAIL.
// env: PORT (47321), PART (city,match), FACTION (tide), MODE (trial2; duel, stand ...), QUALITY (medium), PHONE=1,
//   OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'tide'
const mode = env.MODE || 'trial2'
const quality = env.QUALITY || 'medium'
const side = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const FILE = '/src/features/hero-cloth-folds-physics/register.ts'
let bad = 0

async function open(browser, name) {
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
  const phone = !!env.PHONE
  const page = await (await browser.newContext({ viewport: phone ? { width: 844, height: 390 } : { width: 700, height: 560 }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off|plain cloth/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => { window.cloth = (await import(f)).default }, FILE)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${name}-${faction}-${n}.png` })
  }
  return { page, say, shot, errors, robe: () => page.evaluate(() => [...window.cloth.cloth.robes.values()].map((r) => r.info())) }
}

async function city(browser) {
  const { page, say, shot, errors, robe } = await open(browser, 'city')
  await page.evaluate(async (q) => {
    const { BaseHero } = await import('/src/bases/hero/index.ts')
    const own = BaseHero.prototype.update
    BaseHero.prototype.update = function (...a) { window.hero = this; return own.apply(this, a) }
    await window.__bastions.openCity(undefined, { quality: q, time: 'midday' })
    window.noHero = () => { BaseHero.prototype.update = own }
  }, quality)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(1, true) })
  const [r] = await robe()
  say('the hero wears it', r?.faction === faction && r.bones >= 12 && r.materials.includes('coat') && r.materials.includes('trim'), JSON.stringify(r && { bones: r.bones, materials: r.materials }))
  const look = async (n) => {
    await page.evaluate(() => {
      const { x, y, z } = window.hero.root.position
      const q = window.hero.root.rotation.y + 0.6
      window.__bastions.cityView([x + Math.sin(q) * 2.4, y + 1.2, z + Math.cos(q) * 2.4], [x, y + 0.95, z])
      window.__bastions.cityRun(1 / 60, true)
    })
    await shot(n)
  }
  await look('stands')
  // the body carried along and turned by hand: what the cloth does with it
  const moved = await page.evaluate(() => {
    const h = window.hero
    const [r] = window.cloth.cloth.robes.values()
    const run = (n, speed, turn) => {
      let hem = 0, sleeve = 0, ok = true
      for (let f = 0; f < n; f++) {
        h.root.rotation.y += turn / 60
        h.root.position.x += Math.sin(h.root.rotation.y) * speed / 60
        h.root.position.z += Math.cos(h.root.rotation.y) * speed / 60
        h.root.updateMatrixWorld(true)
        h.update(1 / 60, 0)
        const i = r.info()
        for (const s of i.swings) { ok &&= Number.isFinite(s.off); if (/^(skirt|hem)/.test(s.name)) hem = Math.max(hem, s.off) }
        for (const s of i.sleeves) { ok &&= Number.isFinite(s.out + s.side); sleeve = Math.max(sleeve, Math.hypot(s.out, s.side)) }
      }
      return { hem: +hem.toFixed(3), sleeve: +sleeve.toFixed(3), ok }
    }
    const at = h.root.position.clone()
    const yaw = h.root.rotation.y
    const still = run(60, 0, 0)
    const sprint = run(60, 7, 0)
    const turn = run(20, 0, 6)
    run(150, 0, 0)
    const after = run(30, 0, 0)
    h.root.position.copy(at)
    h.root.rotation.y = yaw
    return { still, sprint, turn, after }
  })
  say('a run and a turn swing it, and it comes home', Object.values(moved).every((x) => x.ok) && moved.sprint.hem > moved.after.hem && moved.sprint.hem < 0.6 && moved.after.hem < 0.15, JSON.stringify(moved))
  // off, and on again
  const off = await page.evaluate(async () => {
    const { isWoven } = await import('/src/features/hero-cloth-folds-physics/cloth-shader.ts')
    window.noHero()
    const [r] = window.cloth.cloth.robes.values()
    const root = r.figure.root
    window.cloth.onModeChange()
    const left = []
    root.traverse((o) => {
      if (o.geometry?.attributes.aEbcf) left.push(`${o.name} shape`)
      if (o.material?.isMaterial && isWoven(o.material)) left.push(o.material.name)
    })
    return left
  })
  say('taken off, nothing is left', !off.length, off.join(' '))
  await page.evaluate(() => window.__bastions.cityRun(0.1, true))
  say('and it is on again with the next step', (await robe()).length === 1)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => window.cloth.cloth.robes.size === 0, null, { polling: 100, timeout: 60000 }).catch(() => {})
  say('gone with the city', (await robe()).length === 0)
  say('no errors', !errors.length, errors.join(' | '))
}

async function match(browser) {
  const { page, say, shot, errors, robe } = await open(browser, mode)
  await page.evaluate((m) => window.__bastions.menuMode(m), mode)
  await page.waitForSelector('.ebq-start')
  await page.evaluate((s) => {
    document.querySelector(`[data-key="side:${s}"]`)?.click()
    document.querySelector('.ebq-start').click()
  }, side)
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.launching && !i.hold && i.log.length && window.__bastions.snapshot().player && window.__bastions.programList().length > 20 }, null, { polling: 100 })
  const [r, ...more] = await robe()
  say('dressed when the loading screen lifts', r?.faction === faction && !more.length, JSON.stringify(r && { bones: r.bones, materials: r.materials }))
  const made = () => page.evaluate(() => window.__bastions.programList().filter((p) => p.includes('ebcf-')).length)
  const before = await made()
  await page.evaluate(() => {
    const b = window.__bastions
    b.filmLook(true) // (only the frames asked for are drawn)
    b.skipIntro()
    // (six seconds of a fight, a few of its frames drawn: this machine may draw one a second)
    for (let i = 0; i < 6; i++) {
      b.hold({ forward: i % 3 < 2, sprint: i % 2 === 0 })
      if (i % 3 === 1) b.act('jump')
      b.advanceSim(1)
      window.cloth.update(null, 1 / 60) // (as the game's own frame does)
      b.frameCost(1, true)
    }
    b.hold({})
    const { x, z, yaw } = b.snapshot().player
    b.pinCamera([x + Math.sin(yaw + 0.7) * 2.6, 1.5, z + Math.cos(yaw + 0.7) * 2.6], [x, 1, z])
    b.frameCost(1, false)
  })
  const after = await made()
  say('no cloth compiles in the fight', before === after, `${before} -> ${after}`)
  say('still the player alone', (await robe()).length === 1)
  await shot('fight')
  const ms = await page.evaluate(() => {
    const [r] = window.cloth.cloth.robes.values()
    const { rig } = r
    const t = performance.now()
    for (let i = 0; i < 600; i++) r.move(rig, 1 / 60, { x: 1, z: 1 })
    return (performance.now() - t) / 600
  })
  say('cheap', ms < 1, `${ms.toFixed(3)} ms a frame here`)
  say('no errors', !errors.length, errors.join(' | '))
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const parts = { city, match }
  await Promise.all((env.PART || 'city,match').split(',').map((p) => parts[p](browser)))
  await browser.close()
  console.log(bad ? `${bad} FAILED` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
