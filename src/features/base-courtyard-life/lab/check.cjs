// The four corners in the running game (`npm run dev` first), one city a run. PASS / FAIL, or with OUT=<folder> pictures.
// env: PORT (47321), FACTION (tide), TIME (goldenHour), QUALITY (medium), PHONE=1 (held sideways) or up, OUT, ONLY (comma list of views)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
const quality = env.PHONE ? 'low' : env.QUALITY || 'medium'
const time = env.TIME || 'goldenHour'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: env.PHONE === 'up' ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|courtyard life/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('.ebct-root button')].map((b) => b.outerHTML.slice(0, 80)).filter((h) => /courtyard-life/.test(h)).length)
  const open = async () => {
    await page.evaluate(async ([f, t, q]) => {
      window.yard = (await import('/src/features/base-courtyard-life/register.ts')).default
      window.crowds = (await import('/src/features/city-npc-crowds/register.ts')).default
      window.__bastions.openCity(f, { quality: q, time: t })
    }, [faction, time, quality])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  await open()
  const run = (seconds, draw = false) => page.evaluate(([s, d]) => { window.__bastions.cityRun(s, d); return { ...window.yard.life?.info(), programs: window.__bastions.cityInfo().programs } }, [seconds, draw])

  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.addStyleTag({ content: '.ebct-root > :not(canvas), .ebgd-root { visibility: hidden }' })
    // `at`: what to look at, from `off` metres away, `up` high
    const shot = async (name, what, off, up, wait = 0, look = 1) => {
      if (env.ONLY && !env.ONLY.split(',').includes(name.split('-')[0])) return
      if (wait) await run(wait)
      await page.evaluate(([what, off, up, look]) => {
        const { life } = window.yard
        const people = life.cast.people
        const at = {
          spar: () => life.plan.pairs[0], cart: () => ({ x: life.axle.x, z: life.axle.z }), tender: () => life.plan.heaps.market, store: () => life.plan.heaps.store,
          forge: () => life.plan.heaps.forge, tower: () => life.plan.tower, scout: () => (life.plan.scout[1] ? life.scout.p.mind : life.plan.tower), all: () => ({ x: 0, z: 0 }),
        }[what]()
        window.__bastions.cityView([at.x + off[0], up, at.z + off[1]], [at.x, look, at.z])
        return people.length
      }, [what, off, up, look])
      await run(1 / 30, true)
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.PHONE ? 'phone-' : ''}${name}.jpg`), type: 'jpeg', quality: 88 })
    }
    await run(0.5)
    const m = Math.sign(await page.evaluate(() => window.yard.life.plan.heaps.market.x))
    // each blow at its height
    for (const [i, t] of [1.2, 6.05, 7.15, 8.25, 9.35, 10.45].entries()) {
      await page.evaluate((t) => { window.yard.life.pairs[0].t = t - 0.5 }, t)
      await shot(`spar-${i}`, 'spar', [-1.9, 1.9], 1.5, 0.5, 1.05)
    }
    // from the cart's own side
    const side = async (name, right, ahead, wait) => {
      if (wait) await run(wait)
      const off = await page.evaluate(([r, a]) => { const h = window.yard.life.heading; return [Math.cos(h) * r + Math.sin(h) * a, -Math.sin(h) * r + Math.cos(h) * a] }, [right, ahead])
      await shot(name, 'cart', off, 1.5, 0, 0.8)
    }
    await side('cart-a', 3, 1.4)
    await side('cart-b', -2.6, 3, 3)
    await page.evaluate(() => { for (let i = 0; i < 400 && !(window.yard.life.left > 0 && window.yard.life.left < 7); i++) window.__bastions.cityRun(0.2) })
    await side('cart-c', 3, 0.8)
    await shot('tender', 'tender', [-m * 4, 2.6], 1.9)
    await shot('forge', 'forge', [m * 2.6, 3.6], 1.8)
    // the lookout's two rails, and the wave down to the one below
    const until = (look) => page.evaluate((l) => { const { life } = window.yard; for (let i = 0; i < 400 && life.tower.p.look !== l; i++) window.__bastions.cityRun(0.2); window.__bastions.cityRun(1.2) }, look)
    const t = await page.evaluate(() => -Math.sign(window.yard.life.plan.tower.x))
    for (const l of ['rail', 'wave', 'point']) { await until(l); await shot(`tower-${l}`, 'tower', l === 'point' ? [t * 2, 7] : [t * 7.5, 2.6], 4.2, 0, 6.6) }
    await page.evaluate(() => { const { life } = window.yard; for (let i = 0; i < 1500 && life.scout.p.look !== 'wave'; i++) window.__bastions.cityRun(0.2); window.__bastions.cityRun(0.6) })
    await shot('scout', 'scout', [2.4, 2.8], 1.7)
    await shot('scoutfar', 'tower', [t * 9.5, 5.5], 1.8, 0, 4.4)
    await shot('all', 'all', [0, 46], 44, 0, 0)
    console.log(JSON.stringify(await run(0)), [...new Set(errors)].join('\n'))
    await browser.close()
    return
  }

  const first = await run(1, true)
  const cast = { low: 5, medium: 7, high: 9 }[quality]
  say('everybody is there from the first step', first.visible && first.people === cast && first.tower && first.cart.on && first.heaps === 3, JSON.stringify(first))
  const cost = await page.evaluate(() => {
    const { life } = window.yard
    const b = window.__bastions
    b.cityRun(0, true)
    const on = b.cityInfo()
    life.group.visible = false
    const { update } = life
    life.update = () => undefined
    b.cityRun(0, true)
    const off = b.cityInfo()
    life.update = update
    life.group.visible = true
    const spans = []
    const at = { x: 0, z: 15 }
    for (let i = 0; i < 300; i++) { const t = performance.now(); life.update(1 / 60, at, life.shapes); spans.push(performance.now() - t) }
    spans.sort((x, y) => x - y)
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles, of: [off.calls, off.triangles], ms: +spans[150].toFixed(2), slow: +spans[290].toFixed(2) }
  })
  say('few draw calls and triangles', cost.calls <= (quality === 'low' ? 7 : 16), JSON.stringify(cost))
  // half a minute, looked at every half second
  const seen = await page.evaluate(() => {
    const { life } = window.yard
    const out = { spar: 0, stops: 0, inWall: 0, crowdNear: 0 }
    for (let i = 0; i < 90; i++) {
      window.__bastions.cityRun(0.5)
      const n = life.info()
      out.spar += n.sparring > 0
      out.stops += n.cart.left > 0
      const crowd = window.crowds.town?.crowd
      for (const p of life.cast.people) {
        if (p === life.tower.p) continue
        if (crowd && !crowd.grid.free(p.mind.x, p.mind.z)) out.inWall++
        for (const q of crowd?.people ?? []) if (Math.hypot(q.body.x - p.mind.x, q.body.z - p.mind.z) < 0.45) out.crowdNear++
      }
    }
    return out
  })
  say('they spar, and the cart is loaded', seen.spar > 60 && seen.stops > 5, JSON.stringify(seen))
  say('nobody of ours stands in a wall, and nobody of the crowd in ours', seen.inWall === 0 && seen.crowdNear < 6)
  const met = await page.evaluate(() => {
    const { life } = window.yard
    const p = life.pairs[0]
    window.__bastions.cityWarp(p.a.mind.x + 1.4, p.a.mind.z, 0)
    window.__bastions.cityRun(0.6)
    return p.a.mind.attending
  })
  say('the pair greets the player', met)
  const later = await run(1, true)
  say('no shader is made while one walks', later.programs === first.programs, `${first.programs} -> ${later.programs}`)
  say('no button more', (await buttons()) === 0)
  await page.evaluate(() => document.querySelector('.ebct-top [data-do="city"]').click())
  say('not in the Giant City', !(await run(1)).visible)
  await page.evaluate(() => document.querySelector('.ebct-top [data-do="outpost"]')?.click())
  await page.evaluate(() => window.__bastions.cityDefend(true))
  say('nor while the walls are held', !(await run(0.2)).visible)
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(400)
  say('gone after leaving', await page.evaluate(() => !window.yard.life))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
