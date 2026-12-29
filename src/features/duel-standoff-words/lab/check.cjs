// The standoff's words in the built game: PASS / FAIL, and with OUT pictures. One page, every size.
//   npm run build && OUT=<folder> node src/features/duel-standoff-words/lab/check.cjs
// env: SIDE fire | water | earth | air, MODE duel | trial, ROOT=<folder> another build, BEFORE=1 (pictures only, of a build without it)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'fire', MODE = 'duel', OUT, BEFORE } = process.env
const root = path.resolve(process.env.ROOT ?? path.join(__dirname, '../../../../dist'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const SIZES = [[844, 390], [390, 844], [667, 375], [568, 320], [360, 740]]
let bad = 0
const ok = (name, good, more = '') => {
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const B = (f, a) => page.evaluate(f, a)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, mode]) => void window.__bastions.startMode(el, { mode, duel: { foe: el === 'earth' ? 'water' : 'earth' } }), [SIDE, MODE])
  await page.waitForFunction(() => { window.__bastions.skipIntro(); return document.body.dataset.state === 'play' }, null, { polling: 100 })
  await B(() => window.__bastions.filmLook(true))
  const step = (s) => B((n) => window.__bastions.advanceSim(n), s)
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await B(() => window.__bastions.frameCost(1, false))
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 88, animations: 'disabled' })
  }
  /** What can be seen of these, with their boxes. */
  const seen = (q) => B((s) => [...document.querySelectorAll(s)].flatMap((e) => {
    const r = e.getBoundingClientRect()
    const c = getComputedStyle(e)
    return r.width && c.visibility === 'visible' && +c.opacity > 0.05 ? [{ id: e.id || e.className, x: r.x, y: r.y, r: r.right, b: r.bottom }] : []
  }), q)
  const words = () => B(() => document.querySelector('#ebdu-line:not([hidden])')?.innerText.replace(/\s*\n\s*/g, ' | ') ?? '')
  /** `quick`: no pictures, for a line the game takes away after 1.4 s of its own clock on the wall. */
  const sizes = async (what, quick = false) => {
    for (const [width, height] of quick ? SIZES.slice(0, 4) : SIZES) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(quick ? 60 : 120)
      const at = `${what} ${width}x${height}`
      if (!quick) await shot(at.replace(/ /g, '-'))
      if (BEFORE) continue
      const [line] = await seen('#ebdu-line')
      if (!line) { ok(at, false, 'not on the page'); continue }
      const rest = await seen('#ebb-stand,#ebd-call,#ebx-brief,.ebd-mid,.ebd-hp,.ebm-minimap,#btn-pause,#mute,#touch button,#ebe-touch button')
      const over = rest.filter((o) => o.x < line.r - 1 && o.r > line.x + 1 && o.y < line.b - 1 && o.b > line.y + 1).map((o) => o.id)
      ok(at, !over.length && line.x >= 0 && line.r <= width && line.y >= 0, over.length ? `over ${over}` : `${[line.x, line.y, line.r, line.b].map(Math.round)}`)
    }
    await page.setViewportSize({ width: 844, height: 390 })
  }
  // the round's own clock brings it: "Round 1", then both at once
  const came = await B(() => {
    const b = window.__bastions
    for (let i = 0; i < 100; i++) { b.advanceSim(0.05); if (b.duelInfo().standoff) return true }
    return false
  })
  ok('a standoff opens the round', came)
  await sizes('ask')
  if (!BEFORE) {
    ok('it says what to do', /hold Punch.*foot slides.*skip/.test(await words()), await words())
    ok('Punch is lit', await B(() => getComputedStyle(document.getElementById('btn-attack')).outlineStyle === 'solid'))
    await B(() => window.__bastions.hold({ attack: true }))
    await step(0.1)
    ok('held: it says to wait', /^Steady.*foot slides/.test(await words()), await words())
    await sizes('held')
    await B(() => window.__bastions.hold({ attack: false }))
    await step(0.1)
    ok('let go too soon: it says so, and why', /^(Too soon|Fooled) \| .{10}/.test(await words()), await words())
    await sizes('end', true)
    await page.waitForTimeout(1500)
    ok('then it is gone, and Punch is as it was', (await words()) === '' && !(await B(() => /ebdu-/.test(document.body.className))))
    await B(() => { const b = window.__bastions; b.labStandoff(b.duelInfo().foe.id, 7) })
    await step(0.05)
    ok('another one', /hold Punch/.test(await words()), await words())
    await B(() => window.__bastions.hold({ forward: 1 }))
    await step(0.1)
    ok('walked out of it', !/hold Punch/.test(await words()), (await words()) || 'nothing')
    ok('no errors', !errors.length, errors.join(' | '))
  }
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
