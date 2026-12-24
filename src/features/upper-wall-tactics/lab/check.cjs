// The arc, the ladders and the leap in the running game (`npm run dev` first). PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch) or PHONE=tall (390x844), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const size = env.PHONE === 'tall' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 1280, height: 800 }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  let own = '/src/features/upper-wall-tactics/register.ts'
  page.on('request', (r) => { if (r.url().includes('/upper-wall-tactics/register.ts')) own = r.url() })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/upper-wall|THREE\.WebGLProgram|switched off/.test(m.text()) && !/KHR_parallel/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  // (by the address the game itself loaded it from: an edited file gets a new one, and would be a second copy)
  await page.evaluate(async (own) => { window.uw = (await import(own)).running }, own)
  await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }))
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.uw(), null, { polling: 50 })
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const info = () => page.evaluate(() => ({ ...window.uw().info(), on: window.__bastions.cityInfo().defense.on }))
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await run(0.03, true)
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE ? `-phone${env.PHONE}` : ''}-${n}.png` })
  }
  /** Runs until `f` (a string, of `i` = info) is true. */
  const until = (f, most = 60) => page.evaluate(([f, most]) => {
    const ok = new Function('i', `return ${f}`)
    for (let t = 0; t < most; t += 0.1) {
      if (ok(window.uw().info())) return true
      window.__bastions.cityRun(0.1)
    }
    return false
  }, [f, most])
  const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  /** Buttons and signs of ours that lie over another's, or off the page. */
  const clash = () => page.evaluate(() => {
    const seen = (e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0
    const ours = [...document.querySelectorAll('.ebut > *')].filter(seen)
    const all = [...document.querySelectorAll('.ebct-root button, .ebcw-state, .ebwd-name')].filter((e) => seen(e) && !e.closest('.ebut'))
    const out = []
    for (const a of ours) {
      const r = a.getBoundingClientRect()
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${a.className} off the page`)
      if (a.tagName === 'BUTTON' && r.height < 44) out.push(`${a.className} ${r.height} high`)
      for (const b of all) {
        const q = b.getBoundingClientRect()
        if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push(`${a.className} over ${b.className || b.textContent.trim()}`)
      }
    }
    return out
  })
  const tidy = async (where) => { const c = await clash(); say(`${where}: nothing lies over anything`, !c.length, c.join('; ')) }

  await run(0.4)
  let i = await info()
  say('on the wall the arc shows at once', !!i.aim && i.works, i.aim && i.aim.text)
  await tidy('on the wall')
  await shot('arc')
  await page.evaluate(() => window.__bastions.cityRaid().walls.holdThrow(1))
  await run(0.5)
  await shot('held')
  await page.evaluate(() => window.__bastions.cityRaid().walls.dropThrow())
  await page.evaluate(() => { window.__bastions.cityWarp(12, 42.6, 0, 7); window.__bastions.cityRun(0.1); window.__bastions.cityRaid().walls.useCannon() })
  await run(0.8)
  say('a cannon has it too', (await info()).aim !== null && !!(await page.evaluate(() => window.__bastions.cityRaid().walls.manning)))
  await tidy('at a cannon')
  await shot('cannon')
  await page.evaluate(() => window.__bastions.cityRaid().walls.useCannon())

  // ---- a ladder
  await page.evaluate(() => { window.__bastions.cityRaid().raid.sound(); window.__bastions.cityRun(0.1) })
  // (the first wave has lines alone: it is beaten at once)
  await page.evaluate(() => {
    const d = window.__bastions.cityRaid()
    for (let n = 0; n < 400 && d.raid.phase === 'wave'; n++) { for (const r of d.raid.living) d.raid.hurt(r.id, { damage: 1e5 }); window.__bastions.cityRun(0.1) }
    d.raid.sound()
  })
  say('a ladder goes up', await until("i.parties.some((p) => p.kind === 'ladder' && (p.phase === 'raise' || p.phase === 'set'))"))
  i = await info()
  const x = i.parties.find((p) => p.kind === 'ladder').x
  await page.evaluate((x) => window.__bastions.cityWarp(x + (x > 0 ? -5 : 5), 41, x > 0 ? 1 : -1, 7), x)
  say('it is climbed', await until('i.climbing > 1', 30))
  await run(1.2)
  await page.evaluate((x) => window.__bastions.cityView([x + (x > 0 ? 9 : -9), 5, 56], [x, 4, 43]), x)
  await shot('ladder')
  await page.evaluate(() => window.__bastions.cityView(null))
  await page.evaluate((x) => window.__bastions.cityWarp(x + (x > 0 ? -2.5 : 2.5), 41, x > 0 ? 0.7 : -0.7, 7), x)
  await run(0.1)
  say('the blast is offered beside it', await page.evaluate(() => !document.querySelector('.ebut-blast').hidden))
  await tidy('beside a ladder')
  await shot('blast-offered')
  await press('.ebut-blast')
  await run(0.45)
  say('and throws it down', (await info()).toppled > 0)
  await shot('toppled')

  // ---- down and up
  await page.evaluate(() => window.__bastions.cityWarp(8, 41, 0, 7))
  await run(0.2)
  await press('.ebut-leap')
  await run(0.5)
  say('in the air', (await info()).leap === 'road')
  await shot('leap')
  await run(2.6)
  i = await info()
  say('down on the road, on their feet', i.on.y < 0.05 && i.on.z > 44, JSON.stringify([i.on.x, i.on.y, i.on.z]))
  await tidy('on the road')
  await shot('road')
  await page.keyboard.press('KeyZ')
  await run(2.6)
  i = await info()
  say('and up again by its key', i.on.y > 6.9 && !i.leap, JSON.stringify([i.on.x, i.on.y, i.on.z]))
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForTimeout(400)
  say('all of it goes with the raid', await page.evaluate(() => !window.uw() && !document.querySelector('.ebut, .ebut-say')))
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
