// The outer guard in the built game, with real taps and keys on a phone's page: prints PASS or FAIL per point.
//   npm run build && node src/features/siege-outer-guard/lab/check.cjs
//   SIZE=844x390 (default) | 390x844 | 667x375, EL / FOE, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIZE = '844x390', EL = 'flame', FOE = 'stone', OUT } = process.env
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript((el) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, EL)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((d) => {
    const f = () => (k-- > 0 ? requestAnimationFrame(f) : d())
    f()
  }), n)
  /** Game seconds without a picture, then a few frames for the page. */
  const run = async (s) => {
    await page.evaluate((t) => {
      const b = window.__bastions
      b.filmLook(true)
      b.advanceSim(t)
      b.filmLook(false)
    }, s)
    await frames(3)
  }
  const seen = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)]
    .filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((b) => {
      const r = b.getBoundingClientRect()
      const cut = [...b.querySelectorAll('b,small')].some((t) => {
        const q = t.getBoundingClientRect()
        return q.width > 0 && (q.left < r.left || q.right > r.right || q.bottom > r.bottom + 0.5)
      })
      return { name: b.querySelector('b')?.textContent ?? b.textContent.trim(), cut, x: r.x, y: r.y, r: r.right, b: r.bottom }
    }), sel)
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${n}-${SIZE}.jpg`), type: 'jpeg', quality: 84 })
  }
  const state = () => page.evaluate(() => {
    const i = window.__bastions.siegeInfo()
    return {
      open: !document.querySelector('.ebod-drawer').hidden,
      note: document.querySelector('.ebod-note').textContent,
      head: document.querySelector('.ebou-row>p')?.textContent,
      lit: [...document.querySelectorAll('.ebou-row [aria-pressed=true]')].map((b) => b.querySelector('b').textContent).join(),
      g: i.followers.find((f) => f.id === 'siege-outer-guard'), phase: i.phase,
    }
  })
  const openMore = async () => {
    await page.tap('.ebod-open')
    await frames(8)
    await page.tap('.ebho-more')
    await frames(4)
  }

  await page.evaluate(([a, b]) => void window.__bastions.startSiege('defender', a, b, {}), [EL, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await run(1)
  const g0 = (await state()).g
  ok('they stand outside from the start', g0 && g0.left === g0.of && g0.of >= 24 && g0.squads.every((s) => s.z < -50), g0 && `${g0.left} of ${g0.of}`)
  ok('at rest: one Orders button, nothing new on the screen', (await seen('.ebod button')).length === 1 && !(await seen('.ebou-row')).length)
  await shot('1-rest')
  await page.tap('.ebod-open')
  await frames(8)
  ok('the tray opens with the orders alone', !(await seen('.ebou-row button')).length)
  await page.tap('.ebho-more')
  await frames(4)
  const all = await seen('.ebod-drawer button')
  const off = all.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > width + 0.5 || b.b > height + 0.5 || b.r - b.x < 43.5 || b.b - b.y < 43.5)
  const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1).map((b) => `${a.name} / ${b.name}`))
  ok('behind More: the three orders', ['Hold Roads', 'Sortie', 'Fall Back'].every((n) => all.some((b) => b.name === n)), all.map((b) => b.name).join(', '))
  ok('on the page, 44 px, apart', !off.length && !over.length, [...off.map((b) => `${b.name} ${[b.x, b.y, b.r, b.b].map(Math.round)}`), ...over].join('; '))
  ok('no word is cut off', !all.some((b) => b.cut), all.filter((b) => b.cut).map((b) => b.name).join())
  const sticks = await page.evaluate(() => {
    const d = document.querySelector('.ebod-drawer').getBoundingClientRect()
    return [...document.querySelectorAll('#ebe-touch:not([hidden]) button, #btn-attack, #btn-jump')]
      .filter((b) => b.checkVisibility({ visibilityProperty: true }))
      .filter((b) => { const r = b.getBoundingClientRect(); return Math.min(r.right, d.right) - Math.max(r.left, d.left) > 1 && Math.min(r.bottom, d.bottom) - Math.max(r.top, d.top) > 1 })
      .map((b) => b.id || b.className)
  })
  ok('the open tray covers no fighting button', !sticks.length, sticks.join())
  const row = await page.evaluate(() => [...document.querySelectorAll('.ebmo-squads>li')].filter((l) => l.checkVisibility()).map((l) => {
    const b = l.querySelector('b')
    return { name: b.textContent, cut: b.scrollWidth > b.clientWidth + 1 }
  }))
  ok("the squads' row is still the garrison's, every name whole", row.length <= 3 && !row.some((r) => r.cut), row.map((r) => r.name).join())
  let s = await state()
  ok('it says how many stand and what they do', /^Outer guard \d+ of \d+, holding the roads$/.test(s.head) && s.lit === 'Hold Roads', s.head)
  await shot('2-orders')

  await page.tap('[data-guard=back]')
  await frames(4)
  s = await state()
  ok('Fall Back: given, the tray shuts', !s.open && s.g.order === 'back', s.g.said.join(' | '))
  const far = Math.min(...s.g.squads.map((q) => q.z))
  await run(6)
  s = await state()
  ok('they go back to the wall', Math.min(...s.g.squads.map((q) => q.z)) > far + 10, `${far} to ${Math.min(...s.g.squads.map((q) => q.z))}`)
  await openMore()
  await page.keyboard.press('Digit7')
  await frames(4)
  ok('7 is Hold Roads while the tray is open', (await state()).g.order === 'hold' && !(await state()).open)
  await page.keyboard.press('Digit9')
  await frames(4)
  ok('with the tray shut the keys are not ours', (await state()).g.order === 'hold')
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() => window.__bastions.siegeInfo().squads.some((q) => q.side === 'attack' && q.n && q.z > -130))) break
    await run(2)
  }
  // (from where the player would look at it)
  await page.evaluate(() => window.__bastions.pinCamera([14, 13, -64], [-2, 0, -104]))
  await frames(4)
  await shot('3-roads')
  await page.evaluate(() => window.__bastions.pinCamera(null))
  await openMore()
  await page.tap('[data-guard=charge]')
  await run(5)
  s = await state()
  ok('Sortie: they are out', s.g.order === 'charge' && s.g.said.includes('Outer guard, at them!'), `${s.g.left} left`)
  await page.evaluate(() => window.__bastions.pinCamera([16, 13, -76], [-2, 0, -112]))
  await frames(4)
  await shot('4-charge')
  await page.evaluate(() => window.__bastions.pinCamera(null))
  await run(12)
  await openMore()
  s = await state()
  if (s.phase === 'stage1_outer_siege' && s.g.left) {
    // (told to wait, it is marked as off: a finger may press it all the same)
    await page.tap('[data-guard=charge]', { force: true })
    await frames(4)
    s = await state()
    ok('and not again at once: the tray stays and says why', s.open && /^They need \d+ s/.test(s.note), s.note)
    await shot('5-wait')
  }
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
