// usage: node caldera-bots.cjs -- look plan Step 95: a bot match on Kagami Caldera run by advanceSim (no frames needed),
// reporting stuck fighters (moved under 3 m in 60 s, away from every post, core and spawn), who reached the Mirror
// Shrine and each gate, anyone standing in deep water or past the field's round edge.
// env PORT (a built game served there), MODE (conquest / siege, default conquest), MINUTES (default 10), TEAMS.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 400 } })
  const errs = []
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message))
  await p.addInitScript((a) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'kagami-caldera', mode: a.mode, teams: a.teams }))
  }, { mode: process.env.MODE || 'conquest', teams: process.env.TEAMS || 'ffa' })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/?map=kagami-caldera`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 180000, polling: 200 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 900000, polling: 250 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const D = 132
  const axes = { earth: [0, -1], fire: [-1, 0], air: [0, 1], water: [1, 0] }
  const marks = [{ n: 'shrine', x: 0, z: 0 }]
  for (const [id, [x, z]] of Object.entries(axes)) {
    marks.push({ n: `${id}-post`, x: x * D * 0.52, z: z * D * 0.52 })
    marks.push({ n: `${id}-gate`, x: x * (D - 44), z: z * (D - 44) })
    marks.push({ n: `${id}-core`, x: x * D, z: z * D })
    marks.push({ n: `${id}-spawn`, x: x * (D - 30), z: z * (D - 30) })
  }
  const reached = Object.fromEntries(marks.map((m) => [m.n, new Set()]))
  const hist = new Map()
  const stuck = new Map()
  let deep = 0
  let outside = 0
  const minutes = Number(process.env.MINUTES || 10)
  const t0 = Date.now()
  for (let s = 0; s < minutes * 6; s++) {
    await p.evaluate(() => window.__bastions.advanceSim(10))
    const spots = await p.evaluate(() => window.__bastions.fighterSpots())
    for (const f of spots) {
      for (const m of marks) if (Math.hypot(f.x - m.x, f.z - m.z) < 10) reached[m.n].add(f.id)
      const r = Math.hypot(f.x, f.z)
      // open lake (not the island, not on a causeway line)
      if (r > 14 && r < 36 && Math.min(Math.abs(f.x), Math.abs(f.z)) > 5) deep++
      if (r > 186) outside++
      const h = hist.get(f.id) || []
      h.push({ x: f.x, z: f.z })
      if (h.length > 6) h.shift()
      hist.set(f.id, h)
      if (h.length === 6) {
        const span = Math.max(...h.map((q) => Math.hypot(q.x - h[0].x, q.z - h[0].z)))
        const near = marks.some((m) => Math.hypot(f.x - m.x, f.z - m.z) < 16)
        if (span < 3 && !near) stuck.set(f.id, { x: f.x, z: f.z, side: f.f, at: (s + 1) * 10 })
      }
    }
  }
  console.log(JSON.stringify({
    minutes,
    realSeconds: Math.round((Date.now() - t0) / 1000),
    reached: Object.fromEntries(Object.entries(reached).map(([k, v]) => [k, v.size])),
    stuck: [...stuck.entries()].map(([id, v]) => ({ id, ...v })),
    deepSamples: deep,
    outsideSamples: outside,
    snapshot: await p.evaluate(() => { const s = window.__bastions.snapshot(); return { state: s.state, mode: s.mode } }),
    errors: errs,
  }, null, 1))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
