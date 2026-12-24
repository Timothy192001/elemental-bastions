// The War Room's Cannons page and the bought cannons on the walls, in the running game (`npm run dev` first). PASS / FAIL.
// env: PORT (47321), FACTION (flame), PHONE=1 (844x390 touch) or PHONE=tall (390x844), QUALITY (low), PLAIN=1 (buys nothing: the raid as it is without us), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'flame'
const quality = env.QUALITY || 'low'
const size = env.PHONE === 'tall' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 1280, height: 800 }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction} ${size.width}x${size.height}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  let own = '/src/features/wall-cannon-upgrades/register.ts'
  let stations = '/src/features/city-stations/register.ts'
  page.on('request', (r) => {
    if (r.url().includes('/wall-cannon-upgrades/register.ts')) own = r.url()
    if (r.url().includes('/city-stations/register.ts')) stations = r.url()
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /wall-cannon|THREE\.WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 500)) })
  // the tiers' shader is the only one here with `aHeat`
  await page.addInitScript(() => {
    window.heated = 0
    const gl = WebGL2RenderingContext.prototype
    const { shaderSource } = gl
    gl.shaderSource = function (sh, text) { if (/attribute float aHeat/.test(text)) window.heated++; return shaderSource.call(this, sh, text) }
  })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    const levels = Object.fromEntries(['outer-walls', 'elemental-turrets', 'blacksmith', 'training-ground', 'citadel-vault'].map((k) => [k, 4]))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 2950, essence: 100, shards: 0 }, levels }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async ([a, b]) => { window.wc = (await import(a)).running; window.st = (await import(b)).default }, [own, stations])
  await page.evaluate((q) => window.__bastions.openCity(undefined, { quality: q, time: 'goldenHour' }), quality)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE ? `-phone${env.PHONE}` : ''}-${n}.png` })
  }

  // ---- the War Room
  if (!env.PLAIN) {
  await page.waitForFunction(() => window.st.live)
  await page.evaluate(() => window.st.live.open('war-room'))
  await page.waitForSelector('.ebwu-tab')
  /** Every button of the panel: on the page, 44 high, nothing over it or past its edge. */
  const tidy = () => page.evaluate(() => {
    const out = []
    const seen = [...document.querySelectorAll('.ebwr-root h2, .ebwr-root button, .ebwu-top > *, .ebwu-say')].filter((e) => e.getClientRects().length)
    for (const a of seen) {
      const r = a.getBoundingClientRect()
      const name = a.textContent.slice(0, 24)
      if (r.left < 0 || r.right > innerWidth || r.top < 0) out.push(`${name}: off the page`)
      if (a.tagName === 'BUTTON' && r.height < 43.5) out.push(`${name}: ${r.height} high`)
      if (a.scrollWidth > a.clientWidth + 1) out.push(`${name}: cut off`)
      for (const b of seen) {
        const q = b.getBoundingClientRect()
        if (a !== b && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push(`${name} over ${b.textContent.slice(0, 24)}`)
      }
    }
    for (const e of document.querySelectorAll('.ebwu-cards li, .ebwu-page')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className || 'card'} wider than its place`)
    return out
  })
  let c = await tidy()
  say('the War Room with its new button is tidy', !c.length, c.join('; '))
  await shot('war-room')
  await page.click('.ebwu-tab')
  c = await tidy()
  say('and so is the Cannons page', !c.length, c.join('; '))
  say('four cannons, the room\'s own page away', await page.evaluate(() => document.querySelectorAll('.ebwu-cards li').length === 4 && !document.querySelector('.ebwr-body').getClientRects().length))
  await shot('cannons')
  const buy = (id) => page.click(`[data-cannon=${id}]`)
  await buy('cannon-front-3')
  await buy('cannon-front-3')
  await buy('cannon-front-2')
  let text = await page.evaluate(() => document.querySelector('.ebwu-page').textContent)
  say('gold is spent', /650 gold/.test(text) && /Fully upgraded/.test(text), text.slice(0, 140))
  await buy('cannon-front-4')
  await page.evaluate(() => document.querySelector('[data-cannon=cannon-front-1]').click())
  text = await page.evaluate(() => document.querySelector('.ebwu-page').textContent)
  say('and not more than there is', /200 gold/.test(text) && /250 more gold needed/.test(text))
  say('the keyboard stays with the card', await page.evaluate(() => document.activeElement?.dataset?.cannon === 'cannon-front-4'))
  c = await tidy()
  say('still tidy', !c.length, c.join('; '))
  await shot('bought')
  await page.click('.ebwr-tabs [role=tab]:nth-child(2)')
  say('the room\'s own tabs come back', await page.evaluate(() => !document.querySelector('.ebwu-page').getClientRects().length && !!document.querySelector('.ebwr-body').getClientRects().length))
  await page.click('.ebwu-tab')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.ebwr-root'), null, { timeout: 8000 }).catch(() => {})
  say('Escape closes it, and the city is still there', await page.evaluate(() => !document.querySelector('.ebwu-page') && !!window.__bastions.cityInfo()))
  }

  // ---- the walls
  const ours = () => page.evaluate(() => window.heated)
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction((plain) => window.__bastions.cityRaid() && (plain || window.wc().battery?.shown), !!env.PLAIN, { polling: 50 })
  if (!env.PLAIN) say('the bought tiers stand there', JSON.stringify(await page.evaluate(() => window.wc().battery.tiers)).includes('"cannon-front-3":3'))
  await page.evaluate(() => window.__bastions.cityHold(true))
  const run = (s, draw = true) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  await run(0.1)
  const p0 = await ours()
  await page.evaluate(() => window.__bastions.cityView([15.8, 10.2, 40.2], [11.6, 8.3, 45]))
  await run(0.05)
  await shot('tier3')
  await page.evaluate(() => window.__bastions.cityView([18, 9, 60], [0, 7, 44]))
  await run(0.05)
  await shot('wall')
  const cost = env.PLAIN ? null : await page.evaluate(() => {
    const { calls, triangles } = window.__bastions.cityInfo()
    const g = window.__bastions.cityRaid().group.getObjectByName('wall-cannon-upgrades')
    let own = 0
    for (const m of g.children) own += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * m.count
    return { calls, triangles, own, ownCalls: g.children.length }
  })
  if (cost) say('few calls of its own', cost.ownCalls <= 7, JSON.stringify(cost))
  await page.evaluate(() => { window.__bastions.cityView(null); window.__bastions.cityWarp(12, 42.6, 0, 7); window.__bastions.cityRun(0.1); window.__bastions.cityRaid().walls.useCannon() })
  await run(0.8)
  await shot('served')
  const m = await page.evaluate(() => { const w = window.__bastions.cityRaid().walls; w.fire(); const s = w.shots.flying.at(-1); return { id: w.manning?.id, v: Math.hypot(s.v.x, s.v.y, s.v.z), load: w.manning?.loadTime } })
  if (!env.PLAIN) say('served by hand it shoots faster and loads sooner', m.id === 'cannon-front-3' && m.v > 38 && m.load < 3.1, JSON.stringify(m))
  const hud = await page.evaluate(() => [...document.querySelectorAll('[class*=ebwu]')].length)
  say('nothing of it is added to the raid\'s screen', hud === 0)
  await run(0.4)
  if (!env.PLAIN) say('no shader of ours is made once they stand there', (await ours()) === p0 && p0 > 0, `${p0} -> ${await ours()}`)
  await page.evaluate(() => window.__bastions.cityRaid().walls.useCannon())
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForFunction(() => !window.wc().battery, null, { timeout: 8000 }).catch(() => {})
  say('all of it goes with the raid', await page.evaluate(() => !window.wc().battery))
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
