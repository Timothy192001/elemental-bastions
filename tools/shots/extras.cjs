// Look plan release pictures that need a match running a while: one scene per run.
// usage: node extras.cjs <scene> [label]
//   decals    (Step 63) a Fire / Earth fight left to run 20 s by a fixed camera, then the ground it marked
//   corebreak (Step 52.2) the player by the Fire core, the core broken: the camera's low look up, frame by frame
//   crowd     (Step 54) 50 a side, 25 s in, a wide fixed camera on the busiest fight
//   minimap   (Step 95.3) Kagami Caldera's radar with the lake, island and causeways (HUD crop)
// env: PORT (47321), QUALITY (medium), LOADWAIT (600). Pictures: docs/look/<label>/<scene>-*.jpg (label default 'release')
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const scene = process.argv[2]
const label = process.argv[3] || 'release'
const out = path.join(__dirname, '../../docs/look', label)
fs.mkdirSync(out, { recursive: true })
const map = scene === 'minimap' ? 'kagami-caldera' : 'bastions'
const mode = scene === 'minimap' ? 'conquest' : 'siege'

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  p.setDefaultTimeout(600000)
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(([q, map, mode]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('eb_match', JSON.stringify({ map, mode }))
  }, [process.env.QUALITY || 'medium', map, mode])
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 600000, polling: 200 })
  await p.click('.ebq-start')
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: +(process.env.LOADWAIT || 600) * 1000, polling: 500 })
  const B = (f, a) => p.evaluate(f, a)
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  const shot = async (name, clip) => {
    const f = path.join(out, `${scene}-${name}.jpg`)
    await p.screenshot({ path: f, type: 'jpeg', quality: 84, clip })
    console.log('saved', f)
  }
  await B(() => window.__bastions.skipIntro())
  const log = {}
  if (scene === 'decals') {
    await B(() => {
      const b = window.__bastions
      b.warp(-30, -90)
      b.placeBots('earth', [[-4, -62, Math.PI / 2], [-4, -58, Math.PI / 2], [-6, -60, Math.PI / 2], [-5, -64, Math.PI / 2]])
      b.placeBots('fire', [[4, -62, -Math.PI / 2], [4, -58, -Math.PI / 2], [6, -60, -Math.PI / 2], [5, -64, -Math.PI / 2]])
      b.pinCamera([10, 9, -48], [0, 0, -61])
    })
    await frames(5)
    await shot('0s')
    for (const t of [10, 20]) {
      await B(() => window.__bastions.advanceSim(10))
      await frames(5)
      await shot(`${t}s`)
    }
    log.fire = await B(() => window.__bastions.fireInfo && window.__bastions.fireInfo())
  } else if (scene === 'corebreak') {
    await B(() => {
      const b = window.__bastions
      b.warp(80, -80)
      b.stillFoes(3600)
      b.hold({ yaw: Math.atan2(104 - 80, -104 + 80) })
    })
    await frames(20)
    await B(() => window.__bastions.strikeCore('fire'))
    for (let i = 0; i < 8; i++) {
      await frames(4)
      await shot(`f${i}`)
    }
    log.art = await B(() => { const a = window.__bastions.artInfo(); return { coreCines: a.coreCines, coreCine: a.coreCine } })
  } else if (scene === 'crowd') {
    await B(() => { const b = window.__bastions; b.warp(-110, 40); b.army(50); b.advanceSim(25) })
    await frames(5)
    const c = await B(() => window.__bastions.clash())
    await B((c) => window.__bastions.pinCamera([c.x + 26, 18, c.z + 26], [c.x, 0, c.z]), c)
    await frames(6)
    await shot('wide')
    await B(() => window.__bastions.advanceSim(2))
    await frames(6)
    await shot('wide-2s')
    log.clash = c
  } else if (scene === 'minimap') {
    await B(() => { const b = window.__bastions; b.warp(0, -60); b.hold({ yaw: 0 }) })
    await frames(40)
    await shot('radar', { x: 1080, y: 0, width: 200, height: 200 })
    await shot('screen')
  } else {
    console.log('unknown scene', scene)
  }
  console.log(JSON.stringify({ scene, log, errors }))
  await browser.close()
  process.exit(errors.length ? 1 : 0)
})()
