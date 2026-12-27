// The walkable city (src/bases/integration/city-details) in the built game (npm run build first). PASS / FAIL: its door
// in the main menu, every module in the scene, walking, the War Gate, a building's screen and back, leaving.
// env: ROOT (dist), FACTION (tide), PHONE=1 (844x390 touch; PORTRAIT=1 upright), OUT=<folder> (pictures), QUALITY,
// TIME, VIEWS=a,b (only these pictures, no checks), SIDE=city (the pictures in the Giant City; else the outpost)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const faction = env.FACTION || 'tide'
const forge = faction === 'flame' ? 1 : -1

/** where the hero stands (x, z, yaw), or a camera from .. to */
const VIEWS = {
  arrival: { at: [0, 17, Math.PI] },
  gate: { at: [0, 24, 0] },
  overview: { from: [30, 30, 48], to: [-4, 0, -6] },
  market: { from: [-forge * 23.5, 2.6, 17.6], to: [-forge * 29, 1.2, 5] },
  forge: { from: [forge * 15.6, 2.3, 16.8], to: [forge * 24, 1.7, 11] },
  citadel: { from: [-1.5, 2.6, -11], to: [1, 6, -34] },
  yards: { from: [8, 6, -4], to: [25, 0.6, -17] },
  outer: { from: [3, 4.2, 43], to: [-8, 2, 66] },
  homes: { from: [-forge * 12, 3, 28], to: [-forge * 24, 3.2, 33] },
  lodge: { from: [5, 3, -22], to: [-1, 3.6, -34] },
  close: { from: [forge * 17.9, 1.6, 14.9], to: [forge * 20.6, 1.2, 13] },
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const size = phone ? (env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }) : { width: 1280, height: 800 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\./.test(m.text()) && !/KHR_parallel/.test(m.text()))) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const info = () => page.evaluate(() => window.__bastions.cityInfo())
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.SIDE ? env.SIDE + '-' : ''}${n}${phone ? (env.PORTRAIT ? '-upright' : '-phone') : ''}.jpg`), type: 'jpeg', quality: 84 })
  }
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const show = async (n) => {
    const v = VIEWS[n]
    await page.evaluate(({ v }) => {
      const b = window.__bastions
      b.cityView(v.from ?? null, v.to)
      if (v.at) b.cityWarp(...v.at)
      b.cityRun(0.4, true)
    }, { v })
    await frames(2)
    await shot(n)
  }

  await page.evaluate(() => document.querySelector('[data-act="modes"]').click()) // (from the title screen)
  if (!env.VIEWS) {
    const foot = await page.evaluate(() => [...document.querySelectorAll('.ebhub-foot button')].filter((b) => {
      const r = b.getBoundingClientRect()
      return b.scrollWidth > b.clientWidth + 1 || r.bottom > innerHeight || r.right > innerWidth || b !== document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    }).map((b) => b.textContent).join('; '))
    say('its door fits in the main menu', !foot, foot)
    await shot('menu')
  }
  const t0 = Date.now()
  if (env.VIEWS || env.QUALITY) await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q || undefined, time: t || undefined }), [env.QUALITY, env.TIME])
  else await page.click('.ebhub-foot [data-do="city"]')
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  let i = await info()
  say(`${faction}: the city opens`, i.ready && i.faction === faction, `${((Date.now() - t0) / 1000).toFixed(1)} s ${i.failed}`)
  if (i.ready) {
    await page.evaluate(() => window.__bastions.cityHold(true))
    await page.waitForTimeout(700)
    if (env.VIEWS) await page.evaluate(() => document.querySelector('.ebct-hint').remove())
    if (env.VIEWS && env.SIDE === 'city') await page.click('.ebct-top [data-do="city"]')
    if (env.VIEWS) for (const n of env.VIEWS.split(',')) await show(n)
    else {
      say('the hero is there, in their own city', i.hero && i.citizens >= 8, JSON.stringify({ hero: i.hero, citizens: i.citizens }))
      const over = await page.evaluate(() => {
        const out = []
        for (const b of document.querySelectorAll('.ebct-top button')) {
          const r = b.getBoundingClientRect()
          if (r.height < 43.5 || r.width < 43.5 || r.left < 0 || r.right > innerWidth) out.push(`${b.textContent} ${r.width}x${r.height}`)
          if (b !== document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) out.push(`covered: ${b.textContent}`)
        }
        return out.join('; ')
      })
      say('the buttons fit and can be pressed', !over, over)
      // to the gate on foot, up the avenue
      await page.evaluate(() => window.__bastions.cityWarp(0, 25, 0))
      if (phone) {
        const s = await ctx.newCDPSession(page)
        await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 160, y: 280 }] })
        await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 160, y: 205 }] })
        await page.evaluate(() => window.__bastions.cityRun(4))
        await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await page.keyboard.down('ShiftLeft')
        await page.keyboard.down('KeyW')
        await page.evaluate(() => window.__bastions.cityRun(4))
        await page.keyboard.up('KeyW')
        await page.keyboard.up('ShiftLeft')
      }
      i = await info()
      say('walks up to the War Gate, which opens', i.gate === 1 && i.at.z > 33, JSON.stringify(i.at))
      await page.evaluate(() => { window.__bastions.cityWarp(0, 36, 0) })
      if (!phone) {
        await page.keyboard.down('ShiftLeft')
        await page.keyboard.down('KeyW')
        await page.evaluate(() => window.__bastions.cityRun(4))
        await page.keyboard.up('KeyW')
        await page.keyboard.up('ShiftLeft')
        i = await info()
        say('and through it, to the homes outside', i.at.z > 50, JSON.stringify(i.at))
      }
      // each door
      const points = { army: '.ebtr-root', blacksmith: '.ebbs-root', arena: '.ebag-root', 'war-gate': '.ebwg-root', base: '.ebst-root' }
      const seen = new Set()
      for (const [label, x, z] of await page.evaluate(() => window.__bastions.cityPoints())) {
        await page.evaluate(([x, z]) => { window.__bastions.cityWarp(x, z, 0); window.__bastions.cityRun(0.2) }, [x, z])
        const prompt = (await info()).prompt
        await page.click('.ebwk-prompt')
        const at = await page.evaluate((p) => Object.entries(p).find(([, s]) => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(s))?.[0], points)
        if (at) seen.add(at)
        await page.keyboard.press('Escape')
        await frames(2)
        const back = await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.ebct-root'))
        say(`${label}: opens "${at}" and goes back to the city`, prompt === label && !!at && back, `prompt ${prompt}`)
      }
      say('all five of the base\'s screens can be reached on foot', seen.size === 5, [...seen].join())
      // the map, the compass and the signposts, in both views; the city's own sound
      for (const view of ['outpost', 'city']) {
        await page.click(`.ebct-root [data-do="${view}"]`)
        await page.evaluate(() => { window.__bastions.cityWarp(0, 25, 0); window.__bastions.cityRun(0.4, true) })
        i = await info()
        say(`${view}: every place on the map can be walked to`, i.map.places.length >= 6 && i.map.places.every((p) => p.far < 200) && i.map.posts.length >= 3, JSON.stringify(i.map))
        const clash = await page.evaluate(() => {
          const d = document.querySelector('.ebnv-dial').getBoundingClientRect()
          const hit = [...document.querySelectorAll('.ebct-top button:not([hidden]),.ebgd-root:not([hidden]) .ebgd-hint:not([hidden])')].filter((b) => {
            const r = b.getBoundingClientRect()
            return r.width && r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top
          })
          return d.right > innerWidth || d.width < 80 ? 'off the page' : hit.map((b) => b.className || b.textContent).join()
        })
        say(`${view}: the dial is clear of the buttons and the guide`, !clash, clash)
        await shot(`map-${view}-walk`)
        // (the guide has been seen; its last step would lay the practice siege over the rest)
        if (view === 'outpost') await page.evaluate(() => [...document.querySelectorAll('.ebgd-root button')].find((b) => b.textContent === 'Skip guide')?.click())
        await page.click('.ebnv-dial')
        await frames(3)
        say(`${view}: the dial opens the map`, (await info()).map.open)
        await shot(`map-${view}`)
        const id = view === 'city' ? 'Blacksmith' : 'Arena'
        await page.click(`.ebnv-list button:has-text("${id}")`)
        await page.click('.ebnv-go')
        await page.evaluate(() => window.__bastions.cityRun(30))
        i = await info()
        say(`${view}: "Run there" gets to the ${id}`, !i.map.open && !i.map.waypoint && !i.map.walking && i.map.places.find((p) => p.id === (id === 'Arena' ? 'arena' : 'workshop')).far < 4, JSON.stringify(i.at))
        const [post] = i.map.posts
        await page.evaluate((p) => { window.__bastions.cityWarp(p.x + 0.9, p.z + 0.3, -2); window.__bastions.cityRun(0.4, true) }, post)
        await shot(`post-${view}`)
        say(`${view}: a signpost can be read`, /signpost/i.test((await info()).prompt ?? ''), (await info()).prompt)
        await page.click('.ebwk-prompt')
        await page.keyboard.press('Escape')
        i = await info()
        say(`${view}: Escape closes the map, not the city`, !!i && !i.map.open)
      }
      await page.evaluate(() => window.__bastions.cityHold(false))
      await page.waitForFunction(() => { const s = window.__bastions.cityInfo().sound; return s.playing && s.ready > 3 }, null, { polling: 200, timeout: 30000 }).catch(() => {})
      i = await info()
      say('the city sounds on the game\'s own bus', !!i.sound?.playing && i.sound.ready > 3, JSON.stringify(i.sound))
      await page.evaluate(() => window.__bastions.cityHold(true))
      const before = (await info()).time
      await page.click('.ebct-root [data-do="time"]')
      say('the hour can be changed', (await info()).time !== before)
      await page.keyboard.press('Escape')
      say('Escape leaves to the main menu', await page.evaluate(() => !window.__bastions.cityInfo() && !document.querySelector('.ebct-root') && document.querySelector('.ebhub').getClientRects().length > 0))
      if (!phone) {
        // a fight started in the city: the match has the device to itself
        await page.evaluate(() => { const b = window.__bastions; b.openCity(); b.openBase('arena') })
        await page.click('.ebag-door:nth-child(1)')
        await page.click('.ebag-enter')
        await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
        say('a fight started from the city closes it', await page.evaluate(() => !window.__bastions.cityInfo() && !document.querySelector('.ebct-root') && !document.getElementById('hud').hidden))
      }
    }
    console.log(JSON.stringify(await info()))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 6).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
