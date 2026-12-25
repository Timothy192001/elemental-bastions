// The soldiers' armour in the running game (`npm run dev` first, started after the last edit). PASS / FAIL, about a minute.
// OFF=1: the same without the feature, only for its numbers of calls and programs.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch), QUALITY (high), OUT=<folder> (pictures, with and without)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, ok ? '' : more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const size = env.PHONE ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 760, height: 520 } }
  const page = await (await browser.newContext({ ...size, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|armour/i.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'high'])
  if (env.OFF) await page.route('**/soldier-armor-materials/live.ts*', (r) => r.abort())
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    window.arm = await import('/src/features/soldier-armor-materials/register.ts')
    window.squads = (await import('/src/features/garrison-squad-banner/register.ts')).squadInfo
    // (the very copy of three.js the page uses: the city's renderer is seen as it draws)
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /deps\/three\.js/.test(n))
    const { Scene } = await import(url)
    const { onBeforeRender } = Scene.prototype
    Scene.prototype.onBeforeRender = function (...a) { onBeforeRender.apply(this, a); if (a[0].domElement.closest('.ebct-root')) window.cityRenderer = a[0] }
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.squads(), null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityTime?.('midday') })
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const layers = () => page.evaluate(() => window.arm.armourInfo()?.layers ?? -1)
  const calls = () => page.evaluate(() => { const i = window.__bastions.cityInfo(); return { calls: i.calls, triangles: i.triangles, programs: i.programs } })
  if (env.OFF) {
    await run(0.1, true)
    console.log('without: ', JSON.stringify(await calls()))
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend' && !document.querySelector('.ebct-manning'), null, { polling: 200 })
    await run(0.1, true)
    console.log('without: ', JSON.stringify(await calls()))
    await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
    await run(5, true)
    console.log('without: ', JSON.stringify(await calls()))
    return void await browser.close()
  }
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    // (the picture alone)
    const bare = await page.addStyleTag({ content: '.ebct-root *:not(canvas):not(:has(canvas)){visibility:hidden!important}' })
    for (const k of [0, 1]) {
      await page.evaluate((k) => window.arm.armourStrength(k), k)
      await run(0.001, true)
      await page.locator('.ebct-root canvas').first().screenshot({ path: `${env.OUT}/${faction}-${n}-${k ? 'after' : 'before'}.jpg`, type: 'jpeg', quality: 90 })
    }
    await bare.evaluate((e) => e.remove())
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  await run(0.1, true)
  const watch = await layers()
  say('the guards and recruits of the city are worn', watch >= 2, watch)
  const bearer = async (i) => (await page.evaluate(() => window.squads().drawn.bearers))[i]
  const near = async (n, i, far = 2.3) => {
    const b = await bearer(i)
    if (!b) return
    const k = Math.hypot(b[0], b[2]), fx = b[0] / k, fz = b[2] / k, [x, y, z] = [b[4], b[5], b[6]]
    await shot(`${n}-front`, [x + fx * far + fz * 0.7, y + 0.5, z + fz * far - fx * 0.7], [x, y + 0.1, z])
    await shot(`${n}-back`, [x - fx * far + fz, y + 0.5, z - fz * far - fx], [x, y + 0.1, z])
  }
  console.log('    calls, triangles, programs:', JSON.stringify(await calls()))
  await near('guard', 0)

  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend' && !document.querySelector('.ebct-manning'), null, { polling: 200 })
  await run(0.1, true)
  say('so are the garrison and the raiders', (await layers()) === watch + 2, await layers())
  const before = await calls()
  const shaders = () => page.evaluate(() => window.cityRenderer.info.programs.filter((p) => p.cacheKey.includes('soldier-armor')).map((p) => p.cacheKey))
  const early = await shaders()
  await near('garrison', 0)
  // the raid is called and walks up; nothing new is compiled for it by this feature
  await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
  await run(5, true)
  const man = await page.evaluate(() => { const r = window.__bastions.cityRaid().raid.raiders.filter((r) => r.kind !== 'ram' && r.hp > 0)[0]; return r && [r.x, r.y, r.z] })
  if (man) {
    const [x, y, z] = man
    await shot('raider-front', [x + 1.2, y + 1.7, z - 2.3], [x, y + 1, z])
    await shot('raider-back', [x - 1.2, y + 1.7, z + 2.3], [x, y + 1, z])
    await shot('raiders', [x + 3, y + 2.6, z - 6], [x, y + 0.9, z + 1])
  }
  say('the raiders came', !!man)
  const after = await calls()
  const late = (await shaders()).filter((k) => !early.includes(k))
  say('its shaders were ready before the raid', early.length > 0 && !late.length, `${early.length} + ${late.length}`)
  console.log('    of them ours:', early.length)
  console.log('    calls, triangles, programs:', JSON.stringify(before), JSON.stringify(after))
  const own = await page.evaluate(() => [...document.querySelectorAll('[class*="soldier-armor"],[id*="soldier-armor"]')].length)
  say('nothing on the page', own === 0, String(own))
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await run(0.1, true)
  say('the raid gone, its layers are gone', (await layers()) === watch, await layers())
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => window.arm.armourInfo()?.layers === 0, null, { polling: 100, timeout: 15000 }).catch(() => undefined)
  say('and so with the city', (await layers()) === 0, await layers())
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })
