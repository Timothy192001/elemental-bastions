const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  const browser = await chromium.launchPersistentContext('', { timeout: 18000, executablePath: env.CHROME_PATH, args: ['--disable-gpu-watchdog', '--disable-crashpad-for-testing', '--disable-crash-reporter', '--no-zygote', '--single-process', '--in-process-gpu', '--ozone-platform=headless', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  const page = browser.pages()[0] || await browser.newPage()
  console.log('WebGL', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message) && console.error(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((el) => {
    // Capture the world even on hosts without compositor frames.
    if (location.search.includes('offline')) {
      window.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 75)
      window.cancelAnimationFrame = id => clearTimeout(id)
      const context = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        return context.call(this, type, type === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options)
      }
    }
    try { localStorage.setItem('eb_tutorial_seen', '1') } catch {}
    try { localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + el + '"}') } catch {}
    try { localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) } catch {}
  }, env.EL || 'flame')
  // Route the production files in-process so no listening socket is required.
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    const file = path.join(root, decodeURIComponent(u.pathname === '/' ? 'index.html' : u.pathname))
    if (u.hostname !== '127.0.0.1' || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.abort()
    return route.fulfill({path: file})
  })
  await page.bringToFront()
  const offline = env.CHROME_PATH?.includes('headless-shell')
  const device = offline ? await browser.newCDPSession(page) : null
  await page.goto(offline ? 'http://127.0.0.1/?offline' : 'http://127.0.0.1/')
  console.log('Loaded', errors, await page.evaluate(() => [!!window.__bastions,document.body.innerText.slice(0,120)]))
  const report = setInterval(async () => {
    console.log('Loading', await page.evaluate(() => document.body.innerText.slice(0, 160)), errors)
  }, 20000)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  console.log('Menu ready')
  const part = 'attack'
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) env.OUT = '/tmp/bline-shots'
    fs.mkdirSync(env.OUT, { recursive: true })
    for (let i = 0; i < (env.SIZE ? 1 : 2); i++) {
      const w = i ? height : width, h = i ? width : height
      // Headless shell can have a fullscreen window with no window manager.
      if (device) await device.send('Emulation.setDeviceMetricsOverride', {
        width: w, height: h, mobile: true, deviceScaleFactor: 1, screenWidth: w, screenHeight: h,
      })
      else await page.setViewportSize({ width: w, height: h })
      await page.evaluate(() => {
        window.dispatchEvent(new Event('resize'))
        window.__bastions.frameCost(1, false)
      })
      await frames(1)
      const base = path.join(env.OUT, `${part}-${env.EL || 'flame'}-${n}-${w}x${h}`)
      if (offline) {
        const image = await page.evaluate(() => document.querySelector('#view').toDataURL('image/jpeg', 0.95))
        fs.writeFileSync(base + '-world.jpg', Buffer.from(image.split(',')[1], 'base64'))
      }
      if (!offline) await page.screenshot({ path: base + '.jpg', type: 'jpeg', quality: 95, timeout: 4500 })
        .catch(e => { if (!offline) throw e; console.log('World only', e.message.slice(0, 80)) })
    }
  }
  await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), ['attacker', env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  console.log('Attack ready')
  clearInterval(report)
  await page.evaluate(() => window.__bastions.freezeSim(true))
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const scan = async (label, seconds, road = 0) => {
    await run(seconds)
    const sample = await page.evaluate(j => {
      const b = window.__bastions
      const x = b.siegeInfo().followers.find(f => f.id === 'siege-bf-battle-line-ai')
      if (!x) throw new Error('Missing battle lines')
      const m = b.siegeMatch()
      const lane = x.lanes[j]
      const aim = lane.posts.find(p => p.bay && p.z > lane.posts[0].z + 21) ?? lane.posts[1]
      const z = Math.min(-57, Math.max(-157, Math.max(lane.front, aim.z - 7) - 10))
      const focus = Math.max(lane.front, Math.min(lane.front + 4, lane.enemy - 16))
      const road = m.ground.field.lanes[lane.road].line
      let k = 1
      while (k + 1 < road.length && road[k].z < focus) k++
      const a = road[k - 1], c = road[k]
      const x0 = a.x + (c.x - a.x) * (focus - a.z) / (c.z - a.z)
      b.warp(x0, z)
      b.pinCamera([x0 + 3, 8, focus - 15], [x0, 1, focus + 2])
      return { ranks: x.ranks, cuts: lane.posts.filter(p => p.bay).length, lanes: x.lanes.map(l => [l.road, Math.round(l.front), Math.round(l.enemy), l.held]), phase: m.phase }
    }, road)
    console.log(label, JSON.stringify(sample))
    say('live ranks', sample.ranks > 0)
    await shot(label)
    return sample.lanes[road][1]
  }
  const order = async command => say(command, await page.evaluate(c => window.__bastions.siegeMatch().command({ command: c }).ok, command))
  await order('scatter')
  if (env.BAY) {
    await run(8)
    const count = await page.evaluate(() => {
      const b = window.__bastions
      const lines = b.siegeInfo().followers.find(f => f.id === 'siege-bf-battle-line-ai')
      const defenders = [...b.siegeMatch().bands.values()].filter(t => t.q.side === 'defend').flatMap(t => t.q.members)
      let most = 0
      for (const l of lines.lanes) for (const p of l.posts) {
        if (!p.bay) continue
        const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
        const n = defenders.filter(f => Math.abs((f.x - p.x) * s + (f.z - p.z) * c) < 0.95 &&
          Math.abs((f.x - p.x) * c - (f.z - p.z) * s) < p.width / 2 + 0.35).length
        if (n <= most) continue
        most = n
        b.pinCamera([p.x - 8 * s, 4, p.z - 8 * c], [p.x, 0.8, p.z])
      }
      return most
    })
    say('defenders in firing bay', count >= 2, count)
    await shot('bay')
  }
  await scan('contact', env.BAY ? 5 : 13)
  const pushed = await scan('push', 12)
  if (env.CYCLE) {
    await page.evaluate(() => window.__bastions.warp(0, -139))
    await run(0.2)
    await order('follow-hero')
    const back = await scan('rally', 10)
    say('center fell back', back < pushed - 5)
    await order('scatter')
    const forward = await scan('return', 13)
    say('center advanced again', forward > back + 5)
  }
  await scan('works', 12)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
