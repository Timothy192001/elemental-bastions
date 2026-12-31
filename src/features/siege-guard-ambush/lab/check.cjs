// The ambush in the built game, with real taps on a phone's page: PASS or FAIL per point, about a minute, most of it loading.
//   npm run build && node src/features/siege-guard-ambush/lab/check.cjs
//   SIZE=844x390 (default) | 390x844 | 667x375, EL / FOE, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIZE = '844x390', EL = 'stone', FOE = 'flame', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.join(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const ok = (name, good, more = '') => {
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript((el) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: el, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, EL)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('defender', a, b, { wallLevel: 3, turretLevel: 3 }), [EL, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  const small = () => page.setViewportSize({ width: 240, height: 150 })
  const full = () => page.setViewportSize({ width, height })
  const frames = (n) => page.evaluate((k) => new Promise((d) => {
    const f = () => (k-- > 0 ? requestAnimationFrame(f) : d())
    f()
  }), n)
  /** Game seconds without a picture, then a few small frames for the page. */
  const run = async (s) => {
    await small()
    await page.evaluate((t) => {
      const b = window.__bastions
      b.setHealth(1)
      b.filmLook(true)
      b.playOut(t, 1 / 30)
      b.filmLook(false)
    }, s)
    await frames(3)
  }
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await full()
    await page.evaluate(() => window.__bastions.frameCost(1, false, window.__bastions.filmClock()))
    await page.screenshot({ path: path.join(OUT, `${n}-${EL}-${SIZE}.jpg`), type: 'jpeg', quality: 86 })
  }
  const pin = async (n, from, to) => {
    if (!OUT) return
    await page.evaluate(([a, b]) => {
      window.__bastions.filmLook(true)
      window.__bastions.pinCamera(a, b)
      // (whom the last camera did not see has no body yet in the first picture of this one)
      window.__bastions.playOut(0.1, 1 / 30)
    }, [from, to])
    await shot(n)
    await page.evaluate(() => {
      window.__bastions.pinCamera(null)
      window.__bastions.filmLook(false)
    })
  }
  const guard = () => page.evaluate(() => {
    const i = window.__bastions.siegeInfo()
    const g = i.followers.find((f) => f.id === 'siege-outer-guard')
    return { ...g, phase: i.phase, foes: i.foes, open: !document.querySelector('.ebod-drawer').hidden, note: document.querySelector('.ebod-note').textContent, head: document.querySelector('.ebou-row>p')?.textContent }
  })
  const openMore = async () => {
    await full()
    await page.tap('.ebod-open')
    await frames(2)
    await page.tap('.ebho-more')
    await page.waitForTimeout(400)
  }
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('.ebod-drawer button')].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((b) => {
    const r = b.getBoundingClientRect()
    const cut = [...b.querySelectorAll('b,small')].some((t) => {
      const q = t.getBoundingClientRect()
      return q.width > 0 && (q.left < r.left || q.right > r.right || q.bottom > r.bottom + 0.5)
    })
    return { name: b.querySelector('b')?.textContent ?? b.textContent.trim(), cut, x: r.x, y: r.y, r: r.right, b: r.bottom }
  }))

  await run(0.5)
  const rest = await page.evaluate(() => [...document.querySelectorAll('[data-guard]')].filter((b) => b.checkVisibility()).length)
  ok('nothing of it is on the screen while the tray is shut', rest === 0)
  await openMore()
  const all = await boxes()
  const mine = all.find((b) => b.name === 'Ambush')
  ok('behind More: Ambush, beside the other three', !!mine && ['Hold Roads', 'Sortie', 'Fall Back'].every((n) => all.some((b) => b.name === n)), all.map((b) => b.name).join(', '))
  const off = all.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > width + 0.5 || b.b > height + 0.5 || b.r - b.x < 43.5 || b.b - b.y < 43.5)
  const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1).map((b) => `${a.name} / ${b.name}`))
  ok('on the page, 44 px, apart', !off.length && !over.length, [...off.map((b) => `${b.name} ${[b.x, b.y, b.r, b.b].map(Math.round)}`), ...over].join('; '))
  ok('no word is cut off', !all.some((b) => b.cut), all.filter((b) => b.cut).map((b) => b.name).join())
  await shot('1-tray')
  await page.tap('[data-guard=ambush]')
  await frames(2)
  let g = await guard()
  ok('a tap gives it, the tray shuts', g.order === 'ambush' && !g.open, g.said.join(' | '))
  await run(20)
  g = await guard()
  // (from over the wall's foot, wherever along it they lie)
  const mid = (q) => q.filter((u) => u.n).reduce((n, u, _, a) => n + u.x / a.length, 0)
  const x = mid(g.squads)
  await pin('2-hidden', [x + 6, 11, -47], [x, 0, -70])
  let hit = false
  let away = []
  for (let i = 0; i < 40 && !hit; i++) {
    g = await guard()
    away = g.squads.filter((q) => q.n).map((q) => Math.hypot(q.x - q.toX, q.z - q.toZ))
    await run(1)
    hit = (await guard()).said.some((s) => /flank/.test(s))
  }
  ok('they break cover', hit)
  ok('and all lay in their places by then', away.length > 0 && Math.max(...away) < 4, `m from them: ${away.map((d) => d.toFixed(1))}`)
  await run(3)
  const at = mid((await guard()).squads)
  await pin('3-strike', [at + 7, 6, -50], [at, 0.5, -64])
  await run(16)
  g = await guard()
  ok('after the strike they fall back', g.order === 'back' || g.phase !== 'stage1_outer_siege', `${g.order}, ${g.left} of ${g.of} left`)
  // (the siege stands still for this: the wall may fall while the tray opens, and then there is no guard to order)
  await page.evaluate(() => window.__bastions.freezeSim(true))
  g = await guard()
  if (g.phase !== 'stage1_outer_siege') console.log('SKIP  the rest between two ambushes: the wall is down already')
  else {
    await openMore()
    await page.tap('[data-guard=ambush]', { force: true })
    await frames(2)
    g = await guard()
    ok('and not again at once: the tray stays and says why', g.open && /^They need \d+ s/.test(g.note), g.note)
    await shot('4-rest')
  }
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
