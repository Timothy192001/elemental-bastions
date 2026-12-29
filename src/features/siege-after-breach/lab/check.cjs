// The orders behind the wall in the built game, with real taps and keys on a phone's page: prints PASS or FAIL per point.
//   npm run build && node src/features/siege-after-breach/lab/check.cjs
//   SIZE=844x390 (default) | 390x844, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIZE = '844x390', OUT } = process.env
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
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"flame"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (the page is what is checked: without a graphics card the field is only drawn for a picture)
    const gl = WebGL2RenderingContext.prototype
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = gl[k]
      gl[k] = function (...a) {
        if (window.drawn) draw.apply(this, a)
      }
    }
  })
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
        return q.width > 0 && (q.left < r.left || q.right > r.right)
      })
      return { name: b.querySelector('b')?.textContent ?? b.textContent.trim(), cut, x: r.x, y: r.y, r: r.right, b: r.bottom }
    }), sel)
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.evaluate(() => void (window.drawn = true))
    await frames(2)
    await page.screenshot({ path: path.join(OUT, `${n}-${SIZE}.jpg`), type: 'jpeg', quality: 84 })
    await page.evaluate(() => void (window.drawn = false))
  }
  const state = () => page.evaluate(() => ({
    label: document.querySelector('.ebod-open small').textContent,
    open: !document.querySelector('.ebod-drawer').hidden,
    note: document.querySelector('.ebod-note').textContent,
    lit: [...document.querySelectorAll('.ebod-tiles [aria-pressed=true]')].map((b) => b.querySelector('b').textContent).join(),
    to: [...new Set((window.__bastions.siegeMatch().inner?.units ?? []).filter((u) => u.side === 'attacker' && u.soldiers > 0).map((u) => u.order))].sort().join(),
    said: window.said.join(' / '),
  }))
  const tapOpen = async () => {
    await page.tap('.ebod-open')
    await frames(8)
  }
  const more = async () => {
    await tapOpen()
    await page.tap('.ebho-more')
    await frames(4)
  }

  await page.evaluate(() => void window.__bastions.startSiege('attacker', 'flame', 'stone', {}))
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  // every line of the announcer, also one that the next takes the place of at once
  await page.evaluate(() => {
    window.said = []
    const put = Element.prototype.replaceChildren
    Element.prototype.replaceChildren = function (...a) {
      if (this.id === 'ebf-call' && a[0]) window.said.push(a[0].textContent)
      return put.apply(this, a)
    }
  })
  await run(1)

  await more()
  const before = (await seen('.ebod-drawer button')).map((b) => b.name)
  const tall = await page.evaluate(() => document.querySelector('.ebod-drawer').getBoundingClientRect().height)
  ok('before the wall: the plans that were there, none of ours', before.includes('Pincer') && !before.includes('Quiet Guns'), before.join(', '))
  await tapOpen()

  await page.evaluate(() => window.__bastions.siegeMatch().enter())
  await run(1)
  ok('inside, at rest: one Orders button', (await seen('.ebod button')).length === 1)
  await tapOpen()
  ok('the tray opens with the orders alone', !(await seen('.ebib-row button')).length)
  await page.tap('.ebho-more')
  await frames(4)
  const all = await seen('.ebod-drawer button')
  const off = all.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > width + 0.5 || b.b > height + 0.5 || b.r - b.x < 43.5 || b.b - b.y < 43.5)
  const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1).map((b) => `${a.name} / ${b.name}`))
  const names = all.map((b) => b.name)
  ok('behind More: our three in the place of the plans', ['Quiet Guns', 'Cut Off Help', 'Split Up'].every((n) => names.includes(n)) && !names.includes('Pincer'), names.join(', '))
  ok('on the page, 44 px, apart', !off.length && !over.length, [...off.map((b) => b.name), ...over].join('; '))
  const bar = await page.evaluate(() => {
    const b = document.querySelector('#ebw-bar')
    const q = b?.getBoundingClientRect()
    const d = document.querySelector('.ebod-drawer').getBoundingClientRect()
    return !!q && q.height > 0 && b.checkVisibility({ visibilityProperty: true }) && q.left < d.right && q.right > d.left && q.top < d.bottom && q.bottom > d.top
  })
  ok('the champion\'s bar does not run across the tray', !bar)
  ok('no word is cut off', !all.some((b) => b.cut), all.filter((b) => b.cut).map((b) => b.name).join())
  ok('the tray is no taller than it was', (await page.evaluate(() => document.querySelector('.ebod-drawer').getBoundingClientRect().height)) <= tall + 1)
  await shot('1-orders')

  await page.tap('[data-street=guns]')
  await frames(6)
  let s = await state()
  ok('Quiet Guns: the tray shuts, everybody goes to the Workshop', !s.open && s.label === 'To the Workshop' && s.to === 'forge', `${s.label}: ${s.to}`)
  ok('the announcer says so', /Starve their guns/.test(s.said), s.said)
  await frames(10)
  ok('the bar is back once the tray is shut', await page.evaluate(() => !document.querySelector('#ebw-bar') || getComputedStyle(document.querySelector('#ebw-bar')).visibility === 'visible'))
  await shot('2-given')
  for (let i = 0; i < 25 && (s = await state()).label === 'To the Workshop'; i++) await run(3)
  const forge = await page.evaluate(() => window.__bastions.siegeMatch().inner.zones.find((z) => z.id === 'forge').taken)
  ok('the Workshop falls, and all storm on', forge && s.label === 'Storm on!' && s.to === 'auto', `${s.label}: ${s.to}, taken ${forge}`)
  ok('the announcer says that too', /slow down/.test(s.said), s.said)
  await shot('3-storm')

  await more()
  await page.tap('[data-street=guns]')
  await frames(4)
  s = await state()
  ok('once more: the tray stays and says why', s.open && /ours already/.test(s.note), s.note)
  await page.keyboard.press('Digit8')
  await frames(4)
  s = await state()
  ok('key 8 while the tray is open: Cut Off Help', !s.open && s.to === 'barracks', `${s.label}: ${s.to}`)
  await page.keyboard.press('Digit7')
  await frames(4)
  ok('and with the tray shut the keys are not ours', (await state()).to === 'barracks')
  await tapOpen()
  await page.tap('[data-id=hold]')
  await run(1)
  s = await state()
  ok('Hold Line ends it, and is on the button', s.label === 'Hold Line' && s.to === 'gate-court', `${s.label}: ${s.to}`)
  await tapOpen()
  s = await state()
  ok('and it alone is lit', s.lit === 'Hold Line', s.lit)
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
