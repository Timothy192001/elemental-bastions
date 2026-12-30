// Run on dist with SIZE=844x390 or 390x844. CLOCK=1 captures the canvas and screen-media PDF when the compositor is unavailable.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const offline = env.CLOCK === '1'
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
if (offline) args.push('--no-zygote', '--single-process', '--in-process-gpu', '--ozone-platform=headless')
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  const browser = await chromium.launchPersistentContext('', {
    executablePath: env.CHROME_PATH,
    args,
    viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block',
  })
  const page = browser.pages()[0] || await browser.newPage()
  await page.emulateMedia({media: 'screen', reducedMotion: 'reduce'})
  page.setDefaultTimeout(255000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message) && console.error(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((el) => {
    // Software rendering may stall the headless frame clock before boot.
    if (location.search.includes('clock')) {
      window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 50)
      window.cancelAnimationFrame = clearTimeout
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        if (type === 'webgl2') options = { ...options, preserveDrawingBuffer: true }
        return get.call(this, type, options)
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
  await page.goto('http://127.0.0.1/' + (offline ? '?clock' : ''))
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  console.log('Menu ready')
  const part = 'attack'
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) env.OUT = '/tmp/eblo'
    fs.mkdirSync(env.OUT, { recursive: true })
    const base = path.join(env.OUT, `${part}-${env.EL || 'flame'}-${n}-${width}x${height}`)
    if (!offline) return page.screenshot({ path: base + '.jpg', quality: 95 })
    const data = await page.evaluate(() => document.querySelector('#view').toDataURL('image/jpeg',0.96))
    fs.writeFileSync(base+'-world.jpg', Buffer.from(data.split(',')[1], 'base64'))
    await page.pdf({ width: width+'px', height: height+'px', printBackground: true, path: base+'.pdf', timeout: 20000 })
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((b) => b.id || b.className).sort().join(' '))
  await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), ['attacker', env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  console.log("Siege ready")
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  await run(4)
  console.log("Playing")
  await frames(2)
  const tap = async selector => {
    if (!offline) return page.locator(selector).tap()
    await page.evaluate(q=>{
      const b = document.querySelector(q)
      if (!b) throw Error('Missing '+q)
      const r = b.getBoundingClientRect(), x = r.x+r.width/2, y = r.y+r.height/2
      if (!b.contains(document.elementFromPoint(x,y))) throw Error('Obstructed '+q+' '+document.elementFromPoint(x,y)?.className)
      const options = {pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true}
      b.dispatchEvent(new PointerEvent('pointerdown', options))
      b.dispatchEvent(new PointerEvent('pointerup', options))
    },selector)
    await frames(1)
  }
  const debug = () => page.evaluate(() => {
    const b = window.__bastions, m = b.siegeMatch()
    return {
      squads: b.siegeInfo().followers.find(f => f.id === 'siege-bf-lane-orders')?.squads,
      positions: m.scene.squads.map(s => [s.id, Math.round(s.x), Math.round(s.z)]),
      note: document.querySelector('.ebod-note')?.textContent,
    }
  })
  page.on('console', m => { if (m.type() === 'warning' && /eblo|siege-bf/.test(m.text())) console.log(m.text()) })
  try {
    const before = await buttons()
    await tap('.ebod-siege .ebod-open')
    await shot('first')
    // Measure the native layout in the same frame without the lane tiles.
    const original = await page.evaluate(() => {
      const root = document.querySelector('.eblo-on')
      const tiles = root.querySelectorAll('.eblo-open,.eblo-grid')
      root.classList.remove('eblo-on')
      for (const tile of tiles) tile.hidden = true
      const height = root.querySelector('.ebod-drawer').offsetHeight
      for (const tile of tiles) tile.hidden = false
      root.classList.add('eblo-on')
      return height
    })
    const measure = () => page.locator('.ebod-siege .ebod-drawer').evaluate(d => {
      const r = d.getBoundingClientRect()
      return [r.x,r.y,d.offsetWidth,d.offsetHeight]
    })
    const first = await measure()
    const start = await debug()
    console.log(first, start)
    await tap('.eblo-open')
    for (const [id, lane] of [['a1','right'],['a2','gate'],['a3','center'],['a4','left']]) {
      await tap('.eblo-grid [data-squad="'+id+'"]')
      await tap('[data-lane="'+lane+'"].ebod-tile')
    }
    const second = await measure()
    console.log(second, await debug())
    say('height', first[3] <= original && second[3] <= original, {original, first: first[3], lanes: second[3]})
    say('four assignments', (await debug()).squads.map(p=>p.lane).join() === 'right,gate,center,left')
    say('targets',await page.locator('.eblo-grid button').evaluateAll(bs=>bs.every(b=>{
      const r = b.getBoundingClientRect()
      return b.offsetWidth>=44 && b.offsetHeight>=44 && r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth
    })))
    await shot('lanes')
    await tap('.ebod-siege .ebod-open')
    await run(5)
    await frames(4)
    console.log(await debug())
    await shot('player')
    say('no new controls', !(await buttons()).split(' ').some(s=>s.startsWith('eblo-') && !before.includes(s)))
    await page.evaluate(() => {
      const b = window.__bastions, z = b.siegeMatch().ground.field.camp.maxZ
      b.pinCamera([0, 28, z - 25], [0, 0, z + 37])
    })
    await frames(4)
    await shot('field')
    await run(6)
    const march = await debug()
    console.log(march)
    const moved = (id, axis) => march.positions.find(p => p[0] === id)[axis] - start.positions.find(p => p[0] === id)[axis]
    say('flanks split', moved('a1', 1) < -10 && moved('a4', 1) > 10)
    say('middle advances', moved('a2', 2) > 15 && moved('a3', 2) > 15)
    await frames(3)
    await shot('march')
    await tap('.ebod-siege .ebod-open')
    await tap('.eblo-open')
    await tap('.eblo-grid [data-squad=""]')
    await tap('.eblo-grid [data-lane="gate"]')
    say('all squads redirected', (await debug()).squads.every(p => p.lane === 'gate'))
  } catch(e) {
    console.log(e)
    await shot('failed')
    bad++
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch(e=>{ console.error(e); process.exit(1) })
