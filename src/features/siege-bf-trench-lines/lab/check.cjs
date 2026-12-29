// On the built game, OUT points outside the repository. Phone HUD checks from siege-compact-hud.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
let [width, height] = [844, 390]
const side = env.SIDE || 'attacker'
const el = env.EL || 'flame'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side} ${width}x${height}`, what, more) }

;(async () => {
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing']
  let browser
  try {
    browser = await chromium.launch({ executablePath: env.CHROME_PATH, args })
  } catch (e) {
    console.warn('Trying bundled Chromium', e.message.slice(0, 80))
    browser = await chromium.launch({ args: [...args, '--no-zygote', '--single-process', '--in-process-gpu'] })
  }
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: Number(env.DPR || 1) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => { console.error(e.message); errors.push(e.message) })
  page.on('console', (m) => { if (/siege-bf-trench-lines|THREE.WebGLProgram|followers stay/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, el)
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${side}-${width}x${height}-${n}.png`) }) } }
  /** Every button in view: too small, off the page, or over another one or a read-out. */
  const audit = () => B(() => {
    const lengthOf = (x, y) => Math.sqrt(x * x + y * y)
    const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 1
    const box = (e) => { const r = e.getBoundingClientRect(); return { n: e.id || e.className.toString().replace(/ebe-(mv|fist|kick|spark|earth|stone) ?/g, '').trim() || e.textContent.trim(), l: r.left, t: r.top, r: r.right, b: r.bottom, round: getComputedStyle(e).borderRadius === '50%' } }
    const buttons = [...document.querySelectorAll('#ebe-touch:not([hidden]) button, #btn-attack, #btn-jump, .ebod-open, #btn-pause')].filter(seen).map(box)
    const looks = [...document.querySelectorAll('.ebsg-status, .ebsg-map, .ebe-stam, #vitals, #ebf-call')].filter(seen).map(box)
    const wrong = []
    for (const a of buttons) {
      if (Math.min(a.r - a.l, a.b - a.t) < 43.9 && a.n !== 'btn-pause') wrong.push(`${a.n} is ${Math.round(a.r - a.l)}x${Math.round(a.b - a.t)}`)
      if (a.l < 0 || a.t < 0 || a.r > innerWidth || a.b > innerHeight) wrong.push(`${a.n} is off the page`)
    }
    const all = [...buttons, ...looks]
    buttons.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) <= 0.5 || Math.min(a.b, b.b) - Math.max(a.t, b.t) <= 0.5) return
      // (two round ones may share the corners of their boxes)
      if (a.round && b.round && lengthOf((a.l + a.r - b.l - b.r) / 2, (a.t + a.b - b.t - b.b) / 2) >= (a.r - a.l + b.r - b.l) / 2) return
      if (a.round !== b.round) { // (the other's corners are round as well: 3 px of them do not count)
        const [o, q] = a.round ? [a, b] : [b, a]
        const [x, y] = [(o.l + o.r) / 2, (o.t + o.b) / 2]
        if (lengthOf(x - Math.max(q.l, Math.min(q.r, x)), y - Math.max(q.t, Math.min(q.b, y))) >= (o.r - o.l) / 2 - 3) return
      }
      wrong.push(`${a.n} over ${b.n}`)
    }))
    // (a name must fit its button)
    for (const e of document.querySelectorAll('#ebe-touch:not([hidden]) .ebe-name')) if (seen(e) && e.scrollWidth > e.clientWidth + 0.5) wrong.push(`"${e.textContent}" is cut`)
    return { n: buttons.length, area: Math.round(buttons.reduce((s, a) => s + (a.r - a.l) * (a.b - a.t), 0) / (innerWidth * innerHeight) * 1000) / 10, wrong }
  })

  // Fulfil the built files directly on the browser pipe, including all lazy imports.
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
    if (url.hostname !== 'localhost' || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' })
  })
  await page.goto('http://localhost/')
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log('Game ready')
  await B(([s, e]) => void window.__bastions.startSiege(s, e, 'stone'), [side, el])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const live = await B(() => {
    const b = window.__bastions
    const root = b.debug().scene.getObjectByName('siege-bf-trench-lines')
    const f = b.siegeInfo().followers.find(q => q.id === 'siege-bf-trench-lines')
    return { meshes: root?.children.map(o => [o.name, o.count]), count: f?.parapets, cuts: f?.cuts }
  })
  say('Attack only', side === 'attacker' ? live.count > 100 && live.meshes?.length === 5 : !live.meshes, JSON.stringify(live.meshes))
  if (side === 'attacker' && live.cuts && live.count) {
    await page.waitForFunction(() => ['walls', 'stance', null].includes(window.__bastions.siegeInfo().cut), null, { polling: 100 })
    await shot('walk-up')
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    await B(() => window.__bastions.freezeSim(true))
    const bay = line => live.cuts.find(s => s.line === line && s.kind === 'bay' && s.ax > 0 && s.ax < 15)
    const a = bay(0), d = bay(1)
    const x = (a.ax + a.bx) / 2, z = (a.az + a.bz) / 2
    console.log({ a, d })
    await frames(3)
    await shot('spawn')
    for (const size of [[844, 390], [390, 844]]) {
      width = size[0]
      height = size[1]
      await page.setViewportSize({ width, height })
      await B(([x, z]) => {
        const b = window.__bastions
        b.pinCamera(null)
        b.warp(x, z - 2.4)
        b.hold({ yaw: 0 })
        b.advanceSim(0.1)
      }, [x, z])
      await frames(8)
      const hud = await audit()
      say('HUD', !hud.wrong.length, JSON.stringify(hud))
      await shot('hero')
      for (const [name, eye, aim] of [
        ['high', [x + 5, 10, z - 8], [x, 0, z + 1]],
        ['garrison', [d.ax - 1, 3.4, d.az - 6], [d.ax + 3, 0.5, d.az]],
        ['flank', [48, 17, d.az - 12], [51, 0, d.az + 6]],
        ['boards', [x - 3, 1.65, z - 2.1], [x, 0.28, z]],
      ]) {
        await B(([e, a]) => window.__bastions.pinCamera(e, a), [eye, aim])
        await frames(3)
        await shot(name)
      }
    }
    const impact = await B(([x, z, ux, uz]) => {
      const b = window.__bastions
      b.pinCamera(null)
      b.warp(x + uz * 2.7, z - ux * 2.7)
      b.hold({ yaw: Math.atan2(-uz, ux), forward: 1 })
      let max = -100
      for (let i = 0; i < 18; i++) {
        b.advanceSim(0.08)
        const p = b.siegeMatch().hero
        max = Math.max(max, (p.z - z) * ux - (p.x - x) * uz)
      }
      b.release()
      return max
    }, [x, z, a.ux, a.uz])
    say('hero stops before the 1.43 m parapet centre', impact > -0.2 && impact < 1, impact)
  }
  say('no errors', !errors.length, errors.join('\n').slice(0, 1500))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
