// The city's small things in the running game (`npm run dev` first, freshly started): each used on foot, in both yards and
// Defend, and what they cost. PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch) or PHONE=up (390x844), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}${env.PHONE || ''}: ${what}`, ok ? '' : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const touch = !!env.PHONE
  const viewport = env.PHONE === 'up' ? { width: 390, height: 844 } : touch ? { width: 844, height: 390 } : { width: 960, height: 600 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|ambient-interactables/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(5000)
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    // (the very modules the game runs: the dev server gives an edited one another address)
    const url = (part) => performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes(part)) ?? `/src/features${part}`
    window.touches = (await import(url('/city-ambient-interactables/register.ts'))).default
    window.places = await import(url('/city-ambient-interactables/places.ts'))
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.touches.running?.scene, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))

  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.034, true)
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE || ''}-${n}.jpg`, type: 'jpeg', quality: 86 })
    if (from) await page.evaluate(() => window.__bastions.cityView(null))
  }
  /** In front of a thing, looking at it, `far` m from its middle. */
  const goTo = (kind, i = 0, far = 1.5) => page.evaluate(([kind, i, far]) => {
    const p = window.places
    const s = kind === 'bell' ? p.BELL : kind === 'bench' ? p.BENCH : kind === 'bird' ? p.PERCH : p.BRAZIERS[i]
    const at = p.fromSpot(s, 0.25, far)
    window.__bastions.cityWarp(at.x, at.z, s.yaw + Math.PI)
    window.__bastions.cityRun(0.2, false)
  }, [kind, i, far])
  const prompt = async () => (await page.locator('.ebwk-prompt').isVisible()) ? page.locator('.ebwk-prompt').innerText() : ''
  const press = async () => {
    if (touch) return page.locator('.ebwk-prompt').click()
    await page.keyboard.down('e')
    await run(0.05)
    await page.keyboard.up('e')
  }
  const now = () => page.evaluate(() => {
    const r = window.touches.running
    return { doing: r.doing && { kind: r.doing.kind, phase: r.doing.phase, t: +r.doing.t.toFixed(2), weight: +r.doing.weight.toFixed(2) }, lit: r.scene?.lit.filter(Boolean).length, heard: { ...r.sound?.heard }, angle: r.scene?.angle, at: window.__bastions.cityInfo().at }
  })
  /** Seen from the side of whoever uses it. */
  const side = (kind, i, across, up, ahead, look) => page.evaluate(([kind, i, across, up, ahead, look]) => {
    const p = window.places
    const s = kind === 'bell' ? p.BELL : kind === 'bench' ? p.BENCH : kind === 'bird' ? p.PERCH : p.BRAZIERS[i]
    const a = p.fromSpot(s, across, ahead)
    return [[a.x, up, a.z], [s.x, look, s.z]]
  }, [kind, i, across, up, ahead, look])
  /** The prompt keeps clear of everything else on the page. */
  const clear = () => page.evaluate(() => {
    const b = document.querySelector('.ebwk-prompt')
    const r = b.getBoundingClientRect()
    const wrong = []
    if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.height < 44) wrong.push('off the page')
    for (const e of document.querySelectorAll('.ebct-root button, .ebct-root [class*=dial], .ebct-root [class*=map]')) {
      if (e === b || b.contains(e) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const o = e.getBoundingClientRect()
      if (o.width && r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom) wrong.push(e.className || e.textContent)
    }
    return wrong
  })
  await page.waitForTimeout(100)
  const programs = await page.evaluate(() => window.__bastions.cityInfo().programs)

  const things = async (yard) => {
    await goTo('bell', 0, 1.7)
    say(`${yard}: the bell has its prompt`, /Ring/.test(await prompt()), await prompt())
    if (yard === 'outpost') await shot('bell-walk')
    await press()
    await run(0.9)
    say(`${yard}: the prompt is away meanwhile`, !(await prompt()), await prompt())
    if (yard === 'outpost') {
      await shot('bell-a', ...(await side('bell', 0, -3.6, 1.9, 2.8, 1.9)))
      await run(0.4)
      await shot('bell-b', ...(await side('bell', 0, 1.6, 2, 3.4, 1.9)))
      await shot('bell-c', ...(await side('bell', 0, 0.6, 2.2, 7, 2.7)))
    }
    await run(0.8)
    const swings = Math.abs((await now()).angle) > 0.02
    await run(1.4)
    const bell = await now()
    say(`${yard}: two strokes, then the hands are free`, swings && bell.heard.bell >= 2 && !bell.doing, bell)

    await goTo('bird', 0, 1.35)
    say(`${yard}: the bird has its prompt`, /Pet/.test(await prompt()), await prompt())
    if (yard === 'outpost') await shot('bird-look', ...(await side('bird', 0, 0.7, 1.75, 1.35, 1.2)))
    await press()
    await run(1.25)
    if (yard === 'outpost') {
      await shot('bird-a', ...(await side('bird', 0, -1.5, 1.9, 1.3, 1.25)))
      await run(0.25)
      await shot('bird-b', ...(await side('bird', 0, 1.6, 1.8, 0.8, 1.25)))
      await run(0.75)
      await shot('bird-c', ...(await side('bird', 0, 1.6, 1.8, 1.2, 1.3)))
    }
    await run(2)
    const bird = await now()
    say(`${yard}: the bird is petted`, bird.heard.bird >= 2 && !bird.doing, bird)

    await goTo('bench', 0, 1.1)
    say(`${yard}: the bench has its prompt`, /Sit/.test(await prompt()), await prompt())
    await press()
    await run(1.2)
    if (yard === 'outpost') await shot('bench-a', ...(await side('bench', 0, -2.4, 1.2, 1.9, 0.75)))
    await run(1.5)
    const sits = await now()
    say(`${yard}: they sit, and are asked whether to get up`, sits.doing?.phase === 'do' && sits.doing.weight === 1 && /Stand/.test(await prompt()), [sits, await prompt()])
    if (yard === 'outpost') {
      await shot('bench-b', ...(await side('bench', 0, 1.2, 1.4, 2.4, 0.75)))
      await shot('bench-c', ...(await side('bench', 0, -2.6, 0.9, 0.1, 0.7)))
      await shot('bench-walk')
    }
    await press()
    await run(1.6)
    const up = await now()
    say(`${yard}: and up again`, !up.doing && up.heard.rise >= 1 && /Sit/.test(await prompt()), [up, await prompt()])
  }

  /** How near to a thing's middle one gets by running at it. */
  const near = (kind, i = 0) => page.evaluate(([kind, i]) => {
    const p = window.places
    const s = kind === 'bell' ? p.BELL : kind === 'bench' ? p.BENCH : kind === 'bird' ? p.PERCH : p.BRAZIERS[i]
    const b = window.__bastions
    b.cityWarp(s.x, s.z, 0)
    b.cityRun(0.2, false)
    const { at } = b.cityInfo()
    return Math.hypot(at.x - s.x, at.z - s.z)
  }, [kind, i])
  for (const k of ['bell', 'bird', 'brazier']) say(`the ${k} is solid`, (await near(k)) > 0.5, await near(k))

  await shot('plaza', [2, 4.6, 12], [0, 1.6, -4])
  await goTo('bell', 0, 1.7)
  say('its prompt covers nothing', !(await clear()).length, await clear())
  await things('outpost')

  for (let i = 0; i < 4; i++) {
    await goTo('brazier', i, 1.2)
    if (i === 2) await shot('brazier-cold', ...(await side('brazier', i, 0.6, 1.9, 1.6, 0.9)))
    const asked = await prompt()
    await press()
    await run(0.75)
    if (i === 2) await shot('brazier-a', ...(await side('brazier', i, -1.9, 1.7, 0.9, 1)))
    await run(2.2)
    const { lit } = await now()
    say(`brazier ${i} is lit, and asks no more`, /Light/.test(asked) && lit === i + 1 && !/Light/.test(await prompt()), [asked, lit, await prompt()])
    if (i === 2) await shot('brazier-b', ...(await side('brazier', i, -2.4, 1.9, 2.4, 1)))
  }
  say('all four ring a chord', (await now()).heard['all-lit'] === 1, await now())
  if (env.OUT) await shot('gate-lit', [0, 4, 20], [0, 1.6, 33])

  // the stick takes them away at once
  await goTo('bell', 0, 1.7)
  await press()
  await run(0.7)
  const from = await now()
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', key: 's', bubbles: true })))
  await run(1)
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyS', key: 's', bubbles: true })))
  const gone = await now()
  say('a push of the stick lets go', from.doing?.phase === 'do' && !gone.doing && Math.hypot(gone.at.x - from.at.x, gone.at.z - from.at.z) > 0.8, [from, gone])

  await page.locator('.ebct-views [data-do="city"]').first().click()
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'city', null, { polling: 200 })
  await run(0.3, true)
  await shot('city', [2, 4.6, 12], [0, 1.6, -4])
  await things('city')
  console.log(`     ${faction}:`, JSON.stringify(await page.evaluate((programs) => {
    const { scene } = window.touches.running
    const out = { calls: 0, triangles: 0, lights: 0 }
    scene.group.traverseVisible((o) => {
      if (o.isLight) out.lights++
      if (!o.isMesh) return
      out.calls++
      out.triangles += ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.geometry.instanceCount < Infinity ? o.geometry.instanceCount : 1)
    })
    const t = performance.now()
    for (let i = 0; i < 2000; i++) scene.update(1 / 60, { x: 0, z: 0 }, 0.01, null, null)
    return { ...out, msPerFrame: +((performance.now() - t) / 2000).toFixed(4), programs: [programs, window.__bastions.cityInfo().programs] }
  }, programs)))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend', null, { polling: 200 })
  await run(0.1, true)
  say('away while the walls are held', await page.evaluate(() => !window.touches.running.scene.group.visible))
  await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.closeCity() })
  await page.waitForFunction(() => !window.touches.running.scene, null, { polling: 100 })
  say('gone with the city', true)
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })
