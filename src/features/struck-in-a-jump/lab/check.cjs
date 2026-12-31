// A light blow in a jump, in the built game (npm run build first): PASS / FAIL, about a minute, most of it loading.
//   OUT=<folder> node src/features/struck-in-a-jump/lab/check.cjs
// env: EL=fire|water|earth|air, SIZE=844x390 (the picture of the page), ROOT=dist (a build from before shows what it was).
// Run no more than two at once, or Chromium's software renderer dies.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'))

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 360, height: 360 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, EL === 'air' ? 'water' : 'air'])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.stillFoes(999, true)
    /** a jump, met by a blow 0.17 s after the press; what the body did for 1.2 s, and ten pictures of it from the side */
    window.__jump = ({ damage, hold = {}, film }) => {
      H.filmLook(true)
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      H.duelHeal()
      H.warp(0, -7)
      H.warpFoe(9, 16)
      H.playOut(3, 1 / 60)
      H.hold({ yaw: 0, ...hold })
      if (hold.forward) H.playOut(0.9, 1 / 60)
      H.act('jump')
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 2000
      sheet.height = 200
      const g = sheet.getContext('2d')
      const did = new Set()
      for (let k = 0; k < 14; k++) {
        if (k === 2 && damage) H.hurtPlayer(damage, 2)
        for (const r of H.playOut(1 / 12 - 1e-5, 1 / 60)) did.add(r.me.split(' ')[0])
        if (!film || k < 1 || k > 10) continue
        const p = H.duelInfo().player
        const y = H.groundHere(p.x, p.z).h
        H.pinCamera([p.x + 3.1, y + 1.5, p.z + 0.2], [p.x, y + 1.35, p.z])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width, c.height)
        g.drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, (k - 1) * 200, 0, 198, 200)
      }
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      return { did: [...did], sheet: film ? sheet.toDataURL('image/jpeg', 0.92) : '' }
    }
  })
  const jump = (o) => page.evaluate((x) => window.__jump(x), o)
  const thrown = (r) => r.did.includes('flung')
  const light = await jump({ damage: 6, film: !!OUT })
  const run = await jump({ damage: 6, hold: { forward: 1, sprint: true } })
  const heavy = await jump({ damage: 34 })
  say('a light blow leaves a jump a jump', !thrown(light), light.did.join(' '))
  say('and one out of a sprint too', !thrown(run), run.did.join(' '))
  say('a blow that staggers still throws a jumper', thrown(heavy), heavy.did.join(' '))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    save(`strip-${EL}.jpg`, light.sheet)
    const [width, height] = SIZE.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.duelHeal()
      H.warp(0, 6)
      H.warpFoe(0, 9)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.freezeSim(true)
      H.playOut(1.5, 1 / 60)
      H.act('jump')
      H.playOut(0.18, 1 / 60)
      H.hurtPlayer(6, 2)
      H.playOut(0.22, 1 / 60)
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(OUT, `page-${EL}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors on the page', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
