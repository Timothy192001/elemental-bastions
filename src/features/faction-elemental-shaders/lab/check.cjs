// The liquids in the running game (a fresh `npm run dev`: after an edit the page has two copies): one city or one match a
// run. PASS / FAIL: they stand clear of everything solid, no shader fails, at most three draw calls more, no shader is
// made after the city has opened, nothing new on the page, nothing left behind.
// env: PORT (47321), CITY (tide) or MODE (siege), SIZE (844x390), QUALITY (low), OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, CITY = 'tide', MODE, SIZE = '844x390', QUALITY = 'low', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const what = MODE || CITY
const ME = '/src/features/faction-elemental-shaders/register.ts'
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, line, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = width < 1000
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: phone, hasTouch: phone })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|faction liquids/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [CITY, QUALITY])
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (me) => { window.fes = (await import(me)).default }, ME)
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${what}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }

  if (MODE) {
    await page.evaluate((mode) => void window.__bastions.startMode('fire', { mode }), MODE)
    await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.stillFoes(60, true) })
    const got = await page.evaluate(() => window.fes.field.worn.map((w) => w.mesh.material.name))
    say('the canals and the gutters flow', got.includes('eb-liquid-coast') && got.includes('eb-liquid-forge'), got.join(' '))
    const views = await page.evaluate(async () => {
      const { BASE_POS } = await import('/src/game/elements.ts')
      const { heightAt } = await import('/src/game/terrain.ts')
      const out = {}
      for (const el of ['fire', 'water']) {
        const w = window.fes.field.worn.find((x) => x.mesh.material.name === (el === 'fire' ? 'eb-liquid-forge' : 'eb-liquid-coast'))
        const { x, z } = BASE_POS[el]
        const p = w.mesh.geometry.getAttribute('position')
        // (the far end of the longest stretch: the last one laid)
        const [a, b] = [0, p.count - 1].map((i) => [x + p.getX(i), z + p.getZ(i)])
        const y = heightAt(x, z)
        out[el] = [[a[0] * 0.5 + b[0] * 0.5 + 3, y + 4.5, a[1] * 0.5 + b[1] * 0.5 + 3], [b[0], y, b[1]]]
      }
      return out
    })
    if (OUT) for (const [n, [from, to]] of Object.entries(views)) {
      await page.evaluate(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
      await page.waitForTimeout(1500)
      await shot(n)
    }
    await page.evaluate(() => window.__bastions.pinCamera(null))
  } else {
    await page.evaluate(([f, q]) => window.__bastions.openCity(f, { quality: q, time: 'goldenHour' }), [CITY, QUALITY])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 300 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    const run = (s) => page.evaluate((t) => { window.__bastions.cityRun(t, false); window.__bastions.cityRun(0.02, true) }, s)
    for (const view of ['outpost', 'city']) {
      if (view === 'city') await page.evaluate(() => window.fes.city.world.switchView('city', { x: 0, z: 28 }))
      await run(0.5)
      const got = await page.evaluate(async (v) => {
        const { polygonsOverlap } = await import('/src/bases/layout/index.ts')
        const { buildShapes } = await import('/src/bases/walker/index.ts')
        const yard = window.fes.city.now()
        const mine = new Set(yard.solids)
        const areas = (list) => buildShapes(list).map((s) => s.pts.map(([x, z]) => ({ x, z })))
        const others = areas(window.fes.city.world.colliders().filter((c) => !mine.has(c)))
        const hit = areas([...mine]).filter((a) => others.some((b) => polygonsOverlap(a, b))).length
        const b = window.__bastions
        yard.group.visible = false
        b.cityRun(0.01, true)
        const without = b.cityInfo().calls
        yard.group.visible = true
        b.cityRun(0.01, true)
        return { view: v, hit, more: b.cityInfo().calls - without, at: yard.pieces.map((p) => `${p.kind} ${p.x},${p.z}`) }
      }, view)
      say(`${view}: they stand`, got.at.length >= (view === 'outpost' ? 4 : 2), got.at.join(' | '))
      say(`${view}: clear of everything solid`, got.hit === 0, String(got.hit))
      say(`${view}: at most three draw calls more (six with shadows)`, got.more <= (QUALITY === 'low' ? 3 : 6), String(got.more))
      const places = await page.evaluate(() => window.fes.city.now().pieces)
      if (OUT) for (const [i, p] of places.entries()) {
        const from = p.kind === 'trough' ? [p.x + 2.2, 2.1, p.z + 3.4] : [p.x + (p.x > 0 ? -2.6 : 2.6), 2, p.z + 2.6]
        await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, [p.x, 0.15, p.z]])
        await run(1)
        await page.evaluate(() => { for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden' })
        await shot(`${view}-${p.kind}${i}`)
      }
    }
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await run(1)
    const held = await page.evaluate(() => ({ view: window.fes.city.world.view, seen: [...window.fes.city.world.scene.children].some((o) => o.name === 'faction-liquids' && o.visible) }))
    say('Defend: the yard is clear', held.view === 'defend' && !held.seen, JSON.stringify(held))
    await page.evaluate(() => window.__bastions.closeCity())
    await page.waitForTimeout(500)
    say('nothing is left after leaving', await page.evaluate(() => window.fes.city === null))
  }
  say('the feature still runs', await page.evaluate(async () => (await import('/src/features/registry.ts')).features.running.includes('faction-elemental-shaders')))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', what, e.message); process.exit(1) })
