// Arena Duel look pass pictures (m2.5). env: OUT, LABEL, PHONE=1, VIEW=WxH, QUALITY, PORT
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const out = process.env.OUT || '/workspace/eb-duel/shots/m2_5'
  const label = process.env.LABEL || 'desktop'
  const log = (m) => console.log(new Date().toISOString().slice(11, 19), m)
  log('start')
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: process.env.QUALITY || 'medium', port: Number(process.env.PORT || 47400), duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  log('in match')
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(3))
  const d = await B(() => window.__bastions.duelInfo())
  for (let i = 0; i < 3; i++) { await B(() => window.__bastions.frameCost(20)); await page.waitForTimeout(200) }
  await page.screenshot({ path: `${out}/${label}-gameplay.png`, timeout: 400000 })
  log('shot gameplay')
  if (!process.env.PHONE && !process.env.NOWIDE) {
    const mx = (d.player.x + d.foe.x) / 2, mz = (d.player.z + d.foe.z) / 2
    await B((a) => { const H = window.__bastions; H.pinCamera(a.from, a.to); return H.frameCost(8) }, { from: [mx, 70, mz - 110], to: [mx, 0, mz + 30] })
    await page.screenshot({ path: `${out}/${label}-wide.png`, timeout: 400000 })
    log('shot wide')
  }
  console.log(JSON.stringify({ errors: run.errors.slice(0, 8) }))
  await run.close()
})()
