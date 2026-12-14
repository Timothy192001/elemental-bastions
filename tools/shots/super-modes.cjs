// usage: node super-modes.cjs [outDir] -- the bigger super modes (Tim, 14 Dec). MODE=storm (default): the
// Harmonist's storm with its new moves (volley, comet dive, rush, ward, the arcs), stormInfo() after each.
// MODE=awaken: a captain of EL (fire / water / earth / air) awakened among foes: the shock, the aura, an
// echoing combo, a dash trail; awakenInfo() after each. MODE=charge / guard / pad: the Element Charge, the
// element guard walls, the controller strip and card. MODE=voices: the player's calls and battle voices (voiceInfo()). A fixed close camera, no HUD (HUD=1 keeps it).
// PORT (default 47321), W / H (default 844 x 390), Q quality (medium).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
const W = Number(process.env.W || 844)
const H = Number(process.env.H || 390)
const MODE = process.env.MODE || 'storm'
const EL = process.env.EL || 'fire'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage()
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  const bender = MODE === 'storm' ? 'harmonist' : 'element'
  await p.addInitScript(([q, bender]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege', bender, army: 25, teams: 'ffa' }))
    } catch {}
  }, [process.env.Q || 'medium', bender])
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 1500000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 1500000 })
  const side = MODE === 'storm' ? 'fire' : EL
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), side, { timeout: 1500000, polling: 200 })
  await p.click(`[data-key="bender:${bender}"]`, { timeout: 60000 }).catch(() => {})
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const B = (fn, a) => p.evaluate(fn, a)
  await B(() => window.__bastions.freezeSim(true))
  await B(() => window.__bastions.advanceSim(3))
  await B(([x, z]) => window.__bastions.warp(x, z), [Number(process.env.X || 14), Number(process.env.Z || 10)])
  await B(() => window.__bastions.advanceSim(0.5))
  const me = await B(() => window.__bastions.snapshot().player)
  const yaw = await B(() => window.__bastions.punchInfo().yaw)
  const spots = []
  const close = MODE === 'awaken'
  for (let i = 0; i < 14; i++) {
    const d = (close ? 2.2 : 5) + (i % 5) * (close ? 1.3 : 2.6)
    const a = yaw + (i - 7) * (close ? 0.22 : 0.16)
    spots.push([me.x + Math.sin(a) * d, me.z + Math.cos(a) * d, yaw + Math.PI])
  }
  const foes = ['fire', 'water', 'earth', 'air'].filter((e) => e !== side).slice(0, 3)
  for (const el of foes) await B(([el, s]) => window.__bastions.placeBots(el, s), [el, spots.splice(0, 5)])
  await B(() => window.__bastions.stillFoes(60))
  if (process.env.HUD !== '1') await p.addStyleTag({ content: '#hud, #touch, #topbar, #vitals, #hint { visibility: hidden !important; }' })
  const where = async () => (MODE === 'storm' ? B(() => window.__bastions.stormInfo()) : B(() => {
    const s = window.__bastions.snapshot().player
    return { x: s.x, z: s.z, y: 0, g: window.__bastions.groundHere ? window.__bastions.groundHere(s.x, s.z) : 0, yaw: window.__bastions.punchInfo().yaw }
  }))
  const shot = async (name, ang = Number(process.env.ANG || 0.7), dist = Number(process.env.DIST || (MODE === 'storm' ? 8 : 5.5))) => {
    await B(() => window.__bastions.advanceSim(0.02))
    const s = await where()
    const a = s.yaw + ang
    const g = typeof s.g === 'number' ? s.g : 0
    const y = g + (s.y || 0) + 1.1
    await B(([from, to]) => window.__bastions.pinCamera(from, to), [[s.x + Math.sin(a) * dist, y + 1.3, s.z + Math.cos(a) * dist], [s.x, y, s.z]])
    await p.screenshot({ path: `${out}/${MODE}${MODE === 'awaken' ? '-' + EL : ''}-${name}.png` })
  }
  const run = async (secs, step = 0.1) => {
    for (let t = 0; t < secs; t += step) await B((s) => window.__bastions.advanceSim(s), step)
  }
  if (MODE === 'storm') {
    const info = async (label) => console.log(label, JSON.stringify(await B(() => window.__bastions.stormInfo())))
    await B(() => window.__bastions.stormFill(1))
    await B(() => window.__bastions.stormPress())
    await run(1.8)
    await info('storm')
    await shot('orbit')
    await B(() => window.__bastions.hold({ block: true }))
    await run(0.6)
    await info('ward')
    await shot('ward')
    await B(() => window.__bastions.hold({}))
    await run(0.5)
    await B(() => window.__bastions.stormAct('volley'))
    await run(0.12, 0.04)
    await info('volley')
    await shot('volley', 2.4, 9)
    await run(1.2)
    await B(() => window.__bastions.stormAct('dive'))
    await run(0.3, 0.05)
    await info('dive down')
    await shot('dive', 1.6, 11)
    await run(0.25, 0.05)
    await info('dive hit')
    await shot('dive-hit', 1.6, 11)
    await run(1.2)
    await B(() => window.__bastions.stormAct('rush'))
    await run(0.12, 0.04)
    await info('rush')
    await shot('rush', 1.6, 9)
    await run(1)
    await info('end')
  } else if (MODE === 'charge') {
    const info = async (label) => console.log(label, JSON.stringify(await B(() => window.__bastions.chargeInfo())))
    await B(() => window.__bastions.pinCamera(null))
    await B((y) => window.__bastions.hold({ forward: 1, sprint: true, yaw: y }), yaw)
    await run(0.8, 0.05)
    await B(() => window.__bastions.act('dodge'))
    await run(0.15, 0.05)
    await info('charging')
    await shot('go', 1.9, 6)
    await run(0.2, 0.05)
    await info('through')
    await shot('through', 1.9, 6)
    await B(() => window.__bastions.hold({}))
    await run(0.6, 0.1)
    await info('after')
    await shot('after', 2.6, 7)
  } else if (MODE === 'guard') {
    const info = async (label) => console.log(label, JSON.stringify(await B(() => window.__bastions.guardInfo())))
    await B(() => window.__bastions.pinCamera(null))
    await B((y) => window.__bastions.hold({ block: true, yaw: y }), yaw)
    await run(0.3, 0.05)
    await info('up')
    await shot('front', 2.8, 4.5)
    await shot('side', 1.4, 4.5)
    await B(() => window.__bastions.hold({}))
    await run(0.3, 0.05)
    await info('down')
  } else if (MODE === 'pad') {
    await p.addStyleTag({ content: '#hud, #touch, #topbar, #vitals, #hint { visibility: visible !important; }' })
    const pad = (buttons) => B((b) => window.__bastions.pad({ id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', axes: [0, 0, 0, 0], buttons: b }), buttons)
    const none = new Array(17).fill(false)
    await pad(none)
    const press = async (i) => {
      const b = none.slice()
      b[i] = true
      await pad(b)
      await run(0.1, 0.05)
      await pad(none)
      await run(0.1, 0.05)
    }
    await press(15)
    await p.screenshot({ path: `${out}/pad-strip.png` })
    await press(15)
    await p.screenshot({ path: `${out}/pad-strip2.png` })
    await press(9)
    await run(0.2, 0.1)
    await p.screenshot({ path: `${out}/pad-pause.png` })
  } else if (MODE === 'awaken') {
    const info = async (label) => console.log(label, JSON.stringify(await B(() => window.__bastions.awakenInfo())))
    await info('before')
    await B(() => window.__bastions.awakenNow())
    await run(0.15, 0.05)
    await info('shock')
    await shot('shock', 0.7, 7)
    await run(1.2)
    await shot('aura')
    await shot('aura-front', 3.14, 4.5)
    // the shock threw them back: stand three again within reach in front, held still (standing)
    {
      const m = await B(() => window.__bastions.snapshot().player)
      const close = [0, 1, 2].map((i) => [m.x + Math.sin(yaw + (i - 1) * 0.35) * 1.4, m.z + Math.cos(yaw + (i - 1) * 0.35) * 1.4, yaw + Math.PI])
      await B(([el, s]) => window.__bastions.placeBots(el, s), [foes[0], close])
    }
    await B(() => window.__bastions.stillFoes(60, true))
    await run(0.1, 0.05)
    await info('placed')
    // the camera back behind him, looking at the foes; four taps of Punch (a light combo)
    await B(() => window.__bastions.pinCamera(null))
    for (let i = 0; i < 4; i++) {
      await B((y) => window.__bastions.hold({ attack: true, yaw: y }), yaw)
      await run(0.1, 0.05)
      await B((y) => window.__bastions.hold({ yaw: y }), yaw)
      await run(0.3, 0.05)
    }
    await B(() => window.__bastions.hold({}))
    await info('combo')
    await shot('combo', 1.2, 6)
    await B(() => window.__bastions.pinCamera(null))
    await B((y) => window.__bastions.hold({ forward: 1, yaw: y }), yaw)
    await run(0.1, 0.05)
    await B(() => window.__bastions.act('dash'))
    await run(0.1, 0.05)
    await info('dashing')
    await run(0.3, 0.05)
    await B(() => window.__bastions.act('dodge'))
    await run(0.4, 0.05)
    await B(() => window.__bastions.hold({}))
    await info('dash')
    await shot('trail', 2.6, 7)
  } else if (MODE === 'voices') {
    // the player's calls and the battle voices: allies of the player's side near, foes ahead, a free fight
    const vi = async (label) => console.log(label, JSON.stringify(await B(() => window.__bastions.voiceInfo())))
    const mates = []
    for (let i = 0; i < 5; i++) mates.push([me.x - Math.sin(yaw) * 3 + (i - 2) * 1.5, me.z - Math.cos(yaw) * 3, yaw])
    await B(([el, s]) => window.__bastions.placeBots(el, s), [side, mates])
    await B(() => window.__bastions.stillFoes(0))
    await run(0.3, 0.05)
    await vi('start')
    const n = await B(() => window.__bastions.callOrder('charge'))
    await run(0.2, 0.05)
    await vi('charge ' + n)
    await run(4, 0.1)
    await vi('after 4 s')
    await B(() => window.__bastions.callOrder('help'))
    await run(0.2, 0.05)
    await vi('help')
    await run(8, 0.1)
    await vi('after 12 s')
  }
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()
