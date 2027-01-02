const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const side = 'attacker'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side}`, what, more) }
const START = { width: 844, height: 390 }

;(async () => {
  const args = ['--disable-gpu-watchdog', '--disable-frame-rate-limit', '--ozone-platform=headless', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  const browser = await chromium.launchPersistentContext('', {
    executablePath: env.CHROME_PATH, args, viewport: START, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  })
  const page = browser.pages()[0] || await browser.newPage()
  console.log('WebGL', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))
  page.setDefaultTimeout(150000)
  page.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0, 200)) })
  const errors = []
  page.on('pageerror', (e) => { console.error(e.message); errors.push(e.message) })
  page.on('console', (m) => { if (/siege-bf-allied-elemental-fighters|THREE.WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([faction, quality]) => {
    // Some headless hosts stop sending animation frames on a static page.
    const frame = window.requestAnimationFrame.bind(window)
    const cancel = window.cancelAnimationFrame.bind(window)
    const timers = new Map()
    window.requestAnimationFrame = fn => {
      const id = frame(t => {
        clearTimeout(timers.get(id))
        timers.delete(id)
        fn(t)
      })
      timers.set(id, setTimeout(() => {
        timers.delete(id)
        cancel(id)
        fn(performance.now())
      }, 360))
      return id
    }
    window.cancelAnimationFrame = id => {
      clearTimeout(timers.get(id))
      timers.delete(id)
      cancel(id)
    }
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality }))
      localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    } catch {}
  }, [env.EL || 'flame', env.QUALITY || 'medium'])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
    if (url.hostname !== 'game.test' || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' })
  })
  await page.bringToFront()
  await page.goto('https://game.test/', { waitUntil: 'commit' })
  await page.waitForFunction(() => !!window.__bastions, null, { polling: 500, timeout: 300000 })
  console.log('Page loaded')
  await frames(4)
  console.log('Boot', await B(() => document.body.innerText.slice(0, 150)))
  if (!await B(() => !!window.__bastions)) throw new Error('Game did not initialize')
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, e, f]) => void window.__bastions.startSiege(s, e, f), [side, env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  // (the walk-up may be skipped after a second)
  while (await B(() => document.body.dataset.state === 'intro')) { await B(() => window.__bastions.siegeSkip()); await frames(2) }
  console.log('Siege ready')
  const out = env.OUT || '/tmp/elemental-ranks'
  fs.mkdirSync(out, { recursive: true })
  await page.waitForSelector('[data-tactic=charge]', { state: 'attached' })
  await B(() => window.__bastions.freezeSim(true))
  const read = () => B(() => window.__bastions.siegeInfo().followers.find(f => f.id === 'siege-bf-allied-elemental-fighters'))
  const order = async name => {
    await B(id => {
      const button = document.querySelector('.ebod-siege .ebod-open')
      if (button.getAttribute('aria-expanded') !== 'true') button.click()
      document.querySelector('[data-tactic=' + id + ']').click()
      window.__bastions.advanceSim(.05)
    }, name)
    const now = await read()
    say(name, now?.order === name, JSON.stringify(now))
  }
  const shot = async (name, camera) => {
    if (camera) await B(c => window.__bastions.pinCamera(...c), camera)
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await frames(3)
      console.log(name, width, height)
      await page.screenshot({ path: path.join(out, name + '-' + width + '.jpg'), quality: 93 })
    }
  }
  await shot('start')
  const counts = await B(() => window.__bastions.debug().scene.getObjectByName('Allied elemental fighters')?.children.map(o => o.count))
  say('visible robes and hand effects', counts?.[0] >= 1 && counts[1] > 0, counts)
  await order('charge')
  const cast = await B(() => {
    const b = window.__bastions
    for (let i = 0; i < 250; i++) {
      b.advanceSim(.06)
      const team = b.siegeInfo().followers.find(f => f.id === 'siege-bf-allied-elemental-fighters').team
      const found = team.find(f => f.lane === 'center' && f.age > .32 + f.flight * .18)
      if (found) return found
    }
  })
  say('center cast', !!cast, JSON.stringify(cast))
  if (cast) {
    const { x, z } = cast
    await shot('cast', [[x + 2.3, 2, z - 3.5], [x, 1.45, z + 1]])
  }
  await order('hold')
  const before = await read()
  await B(() => window.__bastions.advanceSim(2))
  const after = await read()
  say('hold in place', after.team.every((f, i) => f.z === before.team[i].z && f.x === before.team[i].x))
  await order('left')
  await B(() => window.__bastions.advanceSim(3))
  const flank = (await read()).team[2]
  await shot('flank', [[flank.x + 3, 2.1, flank.z - 4], [flank.x, 1.15, flank.z]])
  await order('gate')
  await B(() => window.__bastions.advanceSim(18))
  console.log('final', await read())
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
