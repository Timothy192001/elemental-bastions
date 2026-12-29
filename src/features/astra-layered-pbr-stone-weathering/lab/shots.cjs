// Pictures of the weathered arena stone in the running game, before and after, and under each layer. With a dev server
// running (PORT, default 47321):
//   OUT=/tmp/stone ARENAS=duel,trial,trial2 Q=high node src/features/astra-layered-pbr-stone-weathering/lab/shots.cjs
// Each arena: the stone without this feature, with it, then rain, frost and soot laid on it, from a camera a few metres
// from the nearest prop, plus one wider view. Also prints how many materials were dressed and the frame's programs.
const fs = require('fs')
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/tmp/eb-visual-critic/node_modules/playwright')) }
const PORT = process.env.PORT || 47321
const OUT = process.env.OUT || '/tmp/stone'
const Q = process.env.Q || 'high'
const W = Number(process.env.W || 960)
const H = Number(process.env.H || 540)
const MAPS = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow', stand: 'ruined-plain' }
const arenas = (process.env.ARENAS || 'duel,trial,trial2').split(',')
const FRAMES = Number(process.env.FRAMES || 4)
const ONLY = process.env.ONLY ? Number(process.env.ONLY) : -1
const frames = (p, n) => p.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k > n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const mode of arenas) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && !/GPU stall|GL Driver/.test(m.text()) && errors.push(m.text().slice(0, 300)))
    await page.addInitScript(([q, mode, map]) => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false, timeOfDay: 'noon' }))
      localStorage.setItem('eb_match', JSON.stringify({ map, mode, side: 'earth' }))
      localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone' }))
    }, [Q, mode, MAPS[mode]])
    await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 300000 })
    await page.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: 900000, polling: 1000 })
    await page.waitForFunction((m) => !!window.__bastions && window.__bastions.menuMode(m), mode, { timeout: 180000, polling: 500 })
    await page.click('.ebq-start', { timeout: 600000 })
    // the arena's team size, if the match setup asks for it (arena-team-modes)
    await page.getByText('1v1', { exact: true }).first().click({ timeout: 8000 }).catch(() => {})
    await page.waitForFunction(() => !window.__bastions.loadInfo().up, null, { timeout: 900000, polling: 1000 }).catch(() => console.log('load screen still up'))
    await page.evaluate(() => { const b = window.__bastions; b.skipIntro(); b.stillFoes?.(9999); b.advanceSim(0.5) })
    const spots = await page.evaluate(async () => {
      const arena = await import('/src/game/arena-set.ts')
      const maps = await import('/src/game/maps.ts')
      const ruins = await import('/src/game/ruins.ts')
      const terrain = await import('/src/game/terrain.ts')
      const reg = await import('/src/features/astra-layered-pbr-stone-weathering/register.ts')
      const stone = reg.weatheringNow()
      stone?.finishNow()
      const def = maps.currentMap()
      const props = arena.arenaProps(def)
      // the prop nearest the arena's middle, and a ruin
      props.sort((a, b) => (a.x * a.x + a.z * a.z) - (b.x * b.x + b.z * b.z))
      const out = props.slice(0, 2).map((p) => ({ x: p.x, z: p.z, kind: p.kind }))
      const r = ruins.RUINS.find((s) => s.kind !== 'arena')
      if (r) out.push({ x: r.x, z: r.z, kind: 'ruin' })
      return { map: def.id, spots: out, dressed: stone ? stone.dressed.size : -1, size: stone?.size, ready: stone?.ready, h: out.map((s) => terrain.heightAt(s.x, s.z)) }
    })
    console.log(mode, JSON.stringify(spots))
    const set = async (on, layers) => page.evaluate(async ([on, layers]) => {
      const reg = await import('/src/features/astra-layered-pbr-stone-weathering/register.ts')
      const s = reg.weatheringNow()
      s.compare(on)
      s.force(layers)
    }, [on, layers])
    const shoot = async (name, from, to) => {
      await page.evaluate(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
      await frames(page, FRAMES)
      await page.screenshot({ path: `${OUT}/${mode}-${name}.jpg`, quality: 88 })
    }
    for (const [i, s] of spots.spots.entries()) {
      if (ONLY >= 0 && i !== ONLY) continue
      // stand off to the sun's side a few metres, at head height, looking at the prop's middle
      const a = 0.7 + i * 1.3
      const d = s.kind === 'ruin' ? 9 : s.kind === 'wall' ? 6 : 4.2
      const from = [s.x + Math.sin(a) * d, s.kind === 'ruin' ? 3 : 1.7, s.z + Math.cos(a) * d]
      const to = [s.x, s.kind === 'ruin' ? 1 : 1.4, s.z]
      const tag = `${i}-${s.kind}`
      await set(false, null)
      await shoot(`${tag}-before`, from, to)
      await set(true, null)
      await shoot(`${tag}-after`, from, to)
      if (i > 0) continue
      await set(true, { wet: 1, dust: 0.2, snow: 0, foot: 0.9 })
      await shoot(`${tag}-wet`, from, to)
      await set(true, { wet: 0, snow: 0.7, scorch: 0 })
      await shoot(`${tag}-snow`, from, to)
      await set(true, { wet: 0, snow: 0, scorch: 0.9 })
      await shoot(`${tag}-soot`, from, to)
      await set(true, { wet: 0.3, snow: 0, scorch: 0, moss: 1, foot: 1 })
      await shoot(`${tag}-moss`, from, to)
      // close in, to see the grain
      await set(true, null)
      const near = [s.x + Math.sin(a) * 1.6, 1.5, s.z + Math.cos(a) * 1.6]
      await shoot(`${tag}-close-after`, near, to)
      await set(false, null)
      await shoot(`${tag}-close-before`, near, to)
      await set(true, null)
    }
    await page.evaluate(() => window.__bastions.pinCamera(null))
    await frames(page, 20)
    await page.screenshot({ path: `${OUT}/${mode}-play.jpg`, quality: 85 })
    console.log(mode, 'errors', errors.length, errors.slice(0, 4))
    await ctx.close()
  }
  await browser.close()
})()
