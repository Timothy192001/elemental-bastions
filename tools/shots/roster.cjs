// Who is on the field in every mode: starts each mode, takes a picture of the player from the front, of the crowd from the
// side and of the game's own view, and prints who wears what, what moves them and what a frame costs.
// env: MODES (duel,trial,trial2,stand,siege,conquest,assault,depth), EL, FOE, BENDER (harmonist), SHOTS dir, ROOT (dist),
// PORT, QUALITY, PHONE=1 (844x390 touch), SECS (sim seconds before the pictures), COST=1
const path = require('path')
const fs = require('fs')
const http = require('http')
const { chromium } = require('playwright')
const root = path.resolve(__dirname, '../..', process.env.ROOT || 'dist')
const MAPS = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow', stand: 'ruined-plain', assault: 'hollow-citadel' }
const modes = (process.env.MODES || 'duel,trial,trial2,stand,siege,conquest,assault,depth').split(',')
const el = process.env.EL || 'fire'
const out = process.env.SHOTS || '/tmp/roster'
fs.mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end() } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d) })
})
;(async () => {
  await new Promise((r) => server.listen(Number(process.env.PORT || 0), r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const mode of modes) {
    const phone = !!process.env.PHONE
    const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 960, height: 600 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/GPU stall|swiftshader/i.test(m.text()) && errors.push(m.text().slice(0, 300)))
    await page.addInitScript(([map, mode, foe, q, bender]) => {
      localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
      localStorage.setItem('eb_match', JSON.stringify({ map, mode, bender, teams: 'ffa', duel: { foe, rounds: 3, standoff: false, dojo: null } }))
    }, [MAPS[mode] || 'bastions', mode, process.env.FOE || 'air', process.env.QUALITY || 'low', process.env.BENDER || 'element'])
    const t0 = Date.now()
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction((e) => window.__bastions?.menuSide(e), el, { timeout: 300000, polling: 200 })
    const menu = ((Date.now() - t0) / 1000).toFixed(1)
    await page.click('.ebq-start', { timeout: 300000 })
    await page.waitForFunction(() => { const s = window.__bastions.snapshot().state; return s !== 'menu' && !window.__bastions.loadInfo().up }, null, { timeout: 400000, polling: 300 })
    const loaded = ((Date.now() - t0) / 1000).toFixed(1)
    await page.evaluate(async (s) => {
      const h = window.__bastions
      h.skipIntro()
      h.advanceSim(s)
      // (the crowd is baked behind the scenes, one element after the other)
      const until = performance.now() + (h.snapshot().state && h.poolInfo().fighters > 2 ? 60000 : 2500)
      while (performance.now() < until && !(h.crowdInfo().baked.length >= 4 && performance.now() > until - 57500)) await new Promise((r) => setTimeout(r, 300))
    }, Number(process.env.SECS || 5))
    const info = await page.evaluate((cost) => {
      const h = window.__bastions
      return { motion: h.motionInfo(), crowd: h.crowdInfo(), pool: h.poolInfo(), perf: h.perfInfo(), cost: cost ? h.frameCost(12, true) : null, load: h.loadInfo().log?.slice(-1) }
    }, !!process.env.COST)
    console.log(JSON.stringify({ mode, el, menu, loaded, bodies: info.motion.bodies, on: info.motion.on, forge: info.motion.forge.note, crowd: info.crowd, pool: info.pool, perf: info.perf, cost: info.cost, load: info.load, errors: [...new Set(errors)].slice(0, 6) }))
    await page.screenshot({ path: path.join(out, `${mode}-${el}-view.jpg`), quality: 80, type: 'jpeg', timeout: 120000 })
    await page.evaluate(async () => {
      const h = window.__bastions
      const p = h.punchInfo().at || h.snapshot().player
      const yaw = p.yaw ?? 0
      const g = h.groundHere ? h.groundHere(p.x, p.z) : null
      const y = (typeof g === 'number' ? g : g?.height ?? g?.y ?? 0) + (p.y || 0)
      h.pinCamera([p.x + Math.sin(yaw + 0.5) * 3.2, y + 1.5, p.z + Math.cos(yaw + 0.5) * 3.2], [p.x, y + 0.95, p.z])
      await new Promise((r) => setTimeout(r, 1200))
    })
    await page.screenshot({ path: path.join(out, `${mode}-${el}-front.jpg`), quality: 80, type: 'jpeg', timeout: 120000 })
    await ctx.close()
  }
  await browser.close()
  server.close()
})()
