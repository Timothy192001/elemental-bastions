// Arena Duel m4: rock throw and slab shield pictures + numbers. env: OUT, LABEL, PHONE=1, PORT
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const out = process.env.OUT || '/workspace/eb-duel/shots/m4'
  const label = process.env.LABEL || (process.env.PHONE ? 'phone' : 'desktop')
  const log = (m) => console.log(new Date().toISOString().slice(11, 19), m)
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: process.env.QUALITY || 'medium', port: Number(process.env.PORT || 47400), duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  const shot = async (n) => { await B(() => window.__bastions.frameCost(6)); await page.screenshot({ path: `${out}/${label}-${n}.png`, timeout: 400000 }); log('shot ' + n) }
  const side = async (off = 7, h = 2.6) => B((a) => {
    const H = window.__bastions; const d = H.duelInfo(); const mx = (d.player.x + d.foe.x) / 2, mz = (d.player.z + d.foe.z) / 2
    const dx = d.foe.x - d.player.x, dz = d.foe.z - d.player.z, l = Math.hypot(dx, dz) || 1
    H.pinCamera([mx + (dz / l) * a.off, a.h, mz - (dx / l) * a.off], [mx, 1.2, mz])
  }, { off, h })
  const unpin = () => B(() => window.__bastions.pinCamera(null))
  const info = () => B(() => ({ a: window.__bastions.arenaInfo(), d: window.__bastions.duelInfo() }))
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(3))
  await B(() => window.__bastions.stillFoes(120, true))
  // ---- rock throw: three rocks at full charge ----
  const hp0 = (await info()).d.foe.hp
  await B(() => { window.__bastions.arenaRock(1); window.__bastions.advanceSim(0.05) })
  await shot('rock-lift')
  let flying = false
  for (let i = 0; i < 60 && !flying; i++) { await B(() => window.__bastions.advanceSim(0.02)); flying = (await info()).a.flying > 0 }
  await side(9, 3)
  await B(() => window.__bastions.advanceSim(0.06))
  await shot('rock-flight')
  const t0 = await info()
  for (let i = 0; i < 80; i++) { await B(() => window.__bastions.advanceSim(0.02)); const x = await info(); if (x.a.made.rockHits + x.a.made.landed > 0) break }
  await B(() => window.__bastions.advanceSim(0.06))
  await shot('rock-impact')
  await unpin()
  await B(() => window.__bastions.advanceSim(1.2))
  const t1 = await info()
  console.log(JSON.stringify({ rock: { foeHpBefore: hp0, foeHpAfter: t1.d.foe.hp, made: t1.a.made, mid: t0.a } }))
  // ---- slab: raise, then the rival shoots at it ----
  await B(() => window.__bastions.advanceSim(1))
  await B(() => { window.__bastions.arenaSlab(); window.__bastions.advanceSim(0.12) })
  await shot('slab-raised')
  await side(8, 2.4)
  await shot('slab-side')
  await B(() => window.__bastions.advanceSim(0.4))
  const php0 = (await info()).d.player.hp
  let blocked = 0
  for (let n = 0; n < 8; n++) {
    await B((k) => window.__bastions.arenaFoeShot(['shot', 'dagger', 'jab'][k % 3]), n)
    let got = false
    for (let i = 0; i < 25 && !got; i++) {
      await B(() => window.__bastions.advanceSim(0.03))
      const x = await info()
      if (x.a.made.blocked > blocked) { blocked = x.a.made.blocked; got = true; if (n === 0) { await shot('slab-block') } }
      if (x.a.slabs === 0) break
    }
    const x = await info()
    console.log(JSON.stringify({ shot: ['shot', 'dagger', 'jab'][n % 3], blocked, playerHp: x.d.player.hp, slabHp: x.a.slab[0]?.hp ?? null }))
    if (x.a.slabs === 0 || x.a.made.broken > 0) { await shot('slab-shatter'); break }
  }
  await B(() => window.__bastions.advanceSim(0.15))
  await shot('slab-after')
  const fin = await info()
  console.log(JSON.stringify({ slab: { playerHpBefore: php0, playerHpAfter: fin.d.player.hp, made: fin.a.made } }))
  console.log(JSON.stringify({ errors: run.errors.slice(0, 8) }))
  await run.close()
})()
