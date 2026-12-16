// Arena Duel m3 movement pictures and numbers. env: OUT, LABEL, PHONE=1, PORT
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const out = process.env.OUT || '/workspace/eb-duel/shots/m3'
  const label = process.env.LABEL || 'desktop'
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: 'medium', port: Number(process.env.PORT || 47420), duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  const snap = () => B(() => { const p = window.__bastions.snapshot().player; return { x: p.x, y: p.y, z: p.z } })
  const shot = async (n) => { await B(() => window.__bastions.frameCost(6)); await page.screenshot({ path: `${out}/${label}-${n}.png`, timeout: 400000 }) }
  const res = {}
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(3))
  await B(() => window.__bastions.stillFoes(60))
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  let s0 = await snap()
  await B(() => window.__bastions.hold({ forward: 1 }))
  await B(() => window.__bastions.advanceSim(0.6))
  let s1 = await snap(); res.runSpeed = d(s0, s1) / 0.6
  await shot('running')
  await B(() => window.__bastions.hold({}))
  await B(() => window.__bastions.advanceSim(1.5))
  res.stopSlide = null
  await B(() => window.__bastions.hold({ forward: 1 })); await B(() => window.__bastions.advanceSim(0.8))
  let a = await snap(); await B(() => window.__bastions.hold({})); await B(() => window.__bastions.advanceSim(1)); res.stopSlide = d(a, await snap())
  await B(() => window.__bastions.hold({ strafe: 1 })); await B(() => window.__bastions.advanceSim(0.5))
  await shot('strafing')
  await B(() => window.__bastions.hold({})); await B(() => window.__bastions.advanceSim(1))
  a = await snap(); await B(() => window.__bastions.act('dodge')); await B(() => window.__bastions.advanceSim(0.12))
  await shot('dodge'); await B(() => window.__bastions.advanceSim(0.6)); res.dodgeDist = d(a, await snap())
  await B(() => window.__bastions.advanceSim(0.5))
  await B(() => window.__bastions.act('jump')); await B(() => window.__bastions.advanceSim(0.28))
  await shot('jump'); let peak = (await snap()).y
  for (let i = 0; i < 8; i++) { await B(() => window.__bastions.advanceSim(0.05)); peak = Math.max(peak, (await snap()).y) }
  res.jumpPeak = peak
  await B(() => window.__bastions.advanceSim(1))
  await shot('camera')
  console.log(JSON.stringify({ res, errors: run.errors.slice(0, 5) }))
  await run.close()
})()
