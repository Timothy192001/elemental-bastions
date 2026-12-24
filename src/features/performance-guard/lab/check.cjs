// The guard in the built game (npm run build first): PASS / FAIL and pictures. The page is told how long its frames took,
// for a software renderer is slow whatever is drawn. It shows what is done about slow frames, not how fast a phone is.
// env: PART=city / visit / duel (they can run side by side), UPRIGHT=1 (390x844, else 844x390), OUT=<folder>, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const part = env.PART || 'city'
const size = env.UPRIGHT ? { width: 390, height: 844 } : { width: 844, height: 390 }
const tag = `${part} ${size.width}x${size.height}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${tag}: ${what}`, more) }

/** in the page: folded, the readout is away; unfolded, it lies in the bar's own area, on none of its buttons, and the bar
 *  is no bigger for it. So whatever is under the bar, nothing more of it is covered. */
const measure = () => {
  const [bar, me, badge] = ['.ebqa', '.ebpr-read', '.ebqa-badge'].map((q) => document.querySelector(q))
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }
  bar.classList.add('small')
  const away = !me.getClientRects().length
  bar.classList.remove('small')
  const a = me.getBoundingClientRect()
  const hits = [...bar.children].filter((e) => { const r = e.getBoundingClientRect(); return e !== me && a.left < r.right && a.right > r.left && a.top < r.bottom && a.bottom > r.top }).map((e) => e.textContent)
  const inside = a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight
  const mine = box(me)
  // (to the right edge of the longest row, for the bar itself is as wide as it may be)
  const area = () => { const r = [...bar.children].filter((e) => e !== me).map((e) => e.getBoundingClientRect()); return [Math.max(...r.map((x) => x.right)), Math.max(...r.map((x) => x.bottom))] }
  const [right, bottom] = area()
  return { away, hits, inside, grown: a.right > right + 1 || a.bottom > bottom + 1, box: mine, amber: getComputedStyle(badge).borderColor }
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.requestAnimationFrame = (go) => raf((now) => {
      // (everybody who waits for the same frame is told the same time)
      if (now !== was) t = window.frameMs ? t + window.frameMs : Math.max(t, now)
      was = now
      go(t)
    })
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'auto', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/?qa=1`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${tag.replace(' ', '-')}-${n}.jpg`), type: 'jpeg', quality: 84 })
  }
  const text = () => page.evaluate(() => document.querySelector('.ebpr-read')?.textContent ?? '')
  const lies = async () => {
    const m = await page.evaluate(measure)
    say('the readout covers nothing more than the bar did', m.away && m.inside && !m.grown && !m.hits.length, JSON.stringify(m))
  }
  /** Frames of `ms` until `done` (in the page) or `most` of them; how many it took. */
  const frames = (ms, most, done = 'false') => page.evaluate(([ms, most, done]) => new Promise((go) => {
    window.frameMs = ms
    const over = new Function('px', `return ${done}`)
    const canvas = document.querySelector('.ebct-root canvas, .ebso-root canvas')
    let n = 0
    const f = () => (n >= most || over(canvas ? canvas.width / innerWidth : 0) ? go(n) : (n++, requestAnimationFrame(f)))
    requestAnimationFrame(f)
  }), [ms, most, done])
  const pixels = () => page.evaluate(() => +(document.querySelector('.ebct-root canvas, .ebso-root canvas').width / innerWidth).toFixed(2))

  if (part === 'city') {
    await page.evaluate(() => window.__bastions.openCity('tide'))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    // up at the sky: a picture that is soon drawn
    await page.evaluate(() => window.__bastions.cityView([0, 40, 0], [0, 400, 10]))
    await frames(16.6, 40)
    const top = await pixels()
    say('full sharpness while frames are good', top === 1.25, `${top} ${JSON.stringify(await text())}`)
    const programs = () => page.evaluate(() => window.__bastions.cityInfo().programs)
    const had = await programs()
    const down = await frames(45, 80, 'px < 0.75')
    const low = await pixels()
    say('down to the floor on slow frames', low > 0.65 && low < 0.75, `${low} after ${down} frames`)
    await frames(16.6, 32)
    say('the readout says so', /^low 2\/2 0\.70x\nsh off fx \d+%$/.test(await text()), JSON.stringify(await text()))
    await lies()
    await shot('slow')
    const up = await frames(16.6, 1000, 'px > 0.9')
    say('and up again on good ones', (await pixels()) > 0.9, `${await pixels()} after ${up} frames`)
    say('without a new shader', (await programs()) <= had, `${had} -> ${await programs()}`)
    await page.evaluate(() => { window.frameMs = 0; window.__bastions.closeCity() })
    await frames(16.6, 34)
    say('nothing left on the bar in the menu', (await text()) === '', JSON.stringify(await text()))
  } else if (part === 'visit') {
    await page.evaluate(() => { void window.__bastions.visitBase('neighbour-gale') })
    await page.waitForFunction(() => window.__bastions.visitInfo()?.tour?.ready, null, { polling: 300 })
    await frames(16.6, 6)
    const top = await pixels()
    const down = await frames(45, 80, `px < ${top - 0.1}`)
    say('a visit gives up pixels too', (await pixels()) < top - 0.1, `${top} -> ${await pixels()} after ${down} frames`)
    // (a visit draws before the features have their turn: a size changed then would show an empty picture)
    say('and is not left empty by it', await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => {
      const from = document.querySelector('.ebso-root canvas')
      const to = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }).getContext('2d')
      to.drawImage(from, 0, 0, 32, 32)
      go(to.getImageData(0, 0, 32, 32).data.some((v, i) => i % 4 < 3 && v > 8))
    }))))
    await shot('slow')
  } else {
    await page.evaluate(() => { void window.__bastions.startMode('water', { mode: 'duel', map: 'ruined-plain' }) })
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.skipIntro() })
    await frames(16.6, 34)
    const [t, p] = [await text(), await page.evaluate(() => window.__bastions.perfInfo())]
    say('a match shows its own governor', t.startsWith(`${p.tier === 'medium' ? 'med' : p.tier} ${p.frames.step}/`), JSON.stringify(t))
    say('and is left to it', p.pixelRatio === 1.5 * p.frames.res, `${p.pixelRatio} ${p.frames.res}`)
    await lies()
    await shot('hud')
  }
  say('no errors', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
