// How a fighter stands in each arena: contact shadows, light, kicked-up ground, cloth in the wind.
// usage: node grounding.cjs <label>     (after `npm run build`; serves the built game itself)
// env: MODES (trial2,trial,duel,siege), EL, FOE, QUALITY (medium), ROOT (dist), PHONE=1, SHOTS (dir), TOD, COST=1,
//      ONLY (feet,body,back,away,sprint,pivot,land,down)
const path = require('path')
const fs = require('fs')
const http = require('http')
const { chromium } = require('playwright')
const label = process.argv[2] || 'now'
const root = path.resolve(__dirname, '../..', process.env.ROOT || 'dist')
const MAPS = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow', stand: 'ruined-plain' }
const modes = (process.env.MODES || 'trial2,trial,duel,siege').split(',')
const el = process.env.EL || 'earth'
const only = (process.env.ONLY || 'feet,body,back,away,sprint,pivot,land,down').split(',')
const out = process.env.SHOTS || path.join(__dirname, 'shots', 'grounding')
fs.mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end() } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d) })
})
;(async () => {
  await new Promise((r) => server.listen(0, r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const mode of modes) {
    const phone = !!process.env.PHONE
    const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 1120, height: 700 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/GPU stall|swiftshader/i.test(m.text()) && errors.push(m.text().slice(0, 300)))
    await page.addInitScript(([map, mode, foe, q]) => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
      localStorage.setItem('eb_match', JSON.stringify({ map, mode, teams: 'ffa', duel: { foe, rounds: 3, standoff: false, dojo: null } }))
    }, [MAPS[mode] || 'bastions', mode, process.env.FOE || 'air', process.env.QUALITY || 'medium'])
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction((e) => window.__bastions?.menuSide(e), el, { timeout: 300000, polling: 200 })
    await page.click('.ebq-start', { timeout: 300000 })
    await page.waitForFunction(() => { const s = window.__bastions.snapshot().state; return s !== 'menu' && !window.__bastions.loadInfo().up }, null, { timeout: 400000, polling: 300 })
    // from here on every frame is ours: the game's own clock, a sixtieth of a second a frame
    await page.evaluate((tod) => {
      const h = window.__bastions
      h.skipIntro()
      h.stillFoes?.(3600, true)
      h.advanceSim(4)
      h.stillFoes?.(3600, true)
      h.trial2Hold?.(true)
      if (tod) h.timeOfDay(tod)
      h.filmLook(true)
    }, process.env.TOD || '')
    const B = (f, a) => page.evaluate(f, a)
    // pin: from / to around the fighter, turned with them (right, up, ahead)
    const shot = async (name, from, to, who = 'player') => {
      await B(([from, to]) => {
        const h = window.__bastions
        const p = h.punchInfo().at || h.snapshot().player
        const yaw = p.yaw ?? 0
        const g = h.groundHere(p.x, p.z)
        const y = (typeof g === 'number' ? g : g?.height ?? g?.y ?? 0) + (p.y || 0)
        const at = ([r, u, a]) => [p.x + Math.sin(yaw) * a - Math.cos(yaw) * r, y + u, p.z + Math.cos(yaw) * a + Math.sin(yaw) * r]
        h.pinCamera(at(from), at(to))
      }, [from, to])
      // one frame of the game's own loop (the light and the shadow box follow the pinned camera), then ours to keep
      const url = await B(async () => {
        const h = window.__bastions
        h.freezeSim(true)
        h.filmLook(false)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        h.filmLook(true)
        h.freezeSim(false)
        h.frameCost(1, false, h.filmClock())
        const url = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0].toDataURL('image/jpeg', 0.9)
        h.pinCamera(null)
        return url
      })
      fs.writeFileSync(path.join(out, `${label}-${mode}-${el}-${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    }
    // the match goes on, every body posed, nothing drawn
    const run = (frames, hold) => B(([n, hold]) => { const h = window.__bastions; if (hold) h.hold(hold); h.playOut(n / 60) }, [frames, hold])
    await run(40)
    if (only.includes('feet')) await shot('feet', [0.9, 0.55, 1.3], [0, 0.12, 0.05])
    if (only.includes('body')) await shot('body', [1.5, 1.3, 2.6], [0, 0.85, 0])
    if (only.includes('back')) await shot('back', [-1.2, 1.5, -2.8], [0, 0.9, 0])
    if (only.includes('away')) await shot('away', [0.6, 2.6, -6.2], [0, 1, 1])
    if (only.includes('sprint')) {
      await run(50, { forward: 1, sprint: true })
      await shot('sprint', [2.4, 0.9, -1.2], [0, 0.5, -0.4])
    }
    if (only.includes('pivot')) {
      await run(20, { forward: 1, sprint: true })
      await run(11, { forward: -1, sprint: true })
      await shot('pivot', [2.4, 0.9, 1.4], [0, 0.5, 0])
      if (process.env.DUST) {
        // the same moment without the kicked-up ground
        console.log(JSON.stringify(await B(() => { const h = window.__bastions; const s = h.snapshot(); return { me: s.player, kicks: h.groundingInfo(false).kicks, flow: h.flow(), duel: h.duelInfo?.() } })))
        await shot('pivot-bare', [2.4, 0.9, 1.4], [0, 0.5, 0])
        await B(() => window.__bastions.groundingInfo(true))
      }
    }
    await run(40, { forward: 0, sprint: false })
    if (only.includes('land')) {
      await B(() => window.__bastions.act('jump'))
      let n = 0
      await run(6)
      while (n++ < 90 && !(await B(() => window.__bastions.snapshot().player.grounded))) await run(1)
      await run(5)
      await shot('land', [2.2, 1, 2.2], [0, 0.5, 0])
      await run(60)
    }
    if (only.includes('down')) {
      await B(() => window.__bastions.hurtPlayer(5, 30))
      await run(44)
      await shot('down', [2.4, 1.5, 1.8], [0, 0.2, -0.3])
      await run(70)
    }
    const info = await B((cost) => {
      const h = window.__bastions
      return { ground: h.groundingInfo?.(), look: h.lookInfo().shadows, cost: cost ? [0, 1, 2, 3, 4].map(() => h.frameCost(20, true)).map(({ sim, visuals, render, calls }) => ({ sim, visuals, render, calls })) : null }
    }, !!process.env.COST)
    console.log(JSON.stringify({ mode, label, ...info, errors: [...new Set(errors)].slice(0, 6) }))
    await ctx.close()
  }
  await browser.close()
  server.close()
})()
