// usage: node forge-arenas.cjs [outDir] -- the Map Forge arenas (src/maps/arenas) in a real match, in the built game.
// Takes the pictures, then plays: PASS / FAIL for page errors, shaders compiled during the match (must be none), and a
// run from the middle in eight directions (the player gets somewhere and stays inside). Prints the frame's draw calls.
// env ROOT (dist), PORT, ONLY (comma list of ids), MODE (default duel; also trial, trial2, stand), QUALITY (default high),
// VIEWS (comma list out of fight,wide,edge,low,top,preview), PHONE=1 (a touch phone, 844x390), RUN=0 (pictures only).
// `preview` is the setup's Arena row picture (640x360: shrink it to public/maps/<id>.jpg, see map-previews.cjs).
const { startMatch } = require('./combat-common.cjs')
const fs = require('fs')
const phone = !!process.env.PHONE
const SIZE = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 }
// load at a thumbnail size: software WebGL pays per pixel
process.env.VIEW = phone ? '211x98' : '160x90'
const VIEWS = { fight: null, wide: [[-30, 12, -40], [4, 0, 12]], edge: [[-8, 2, 2], [24, 5, 40]], low: [[12, 1.2, -8], [-30, 5, 20]], top: [[0, 95, -70], [0, 0, 0]] }
const PREVIEW = {
  'volcanic-basalt-ridge': [[-20, 6, -26], [6, 3, 14]],
  'coastal-tide-temple': [[16, 5, -10], [-24, 1.5, 22]],
  'alpine-wind-sanctuary': [[14, 4.5, 20], [-6, 7, -20]],
}
;(async () => {
  const out = process.argv[2] || '/tmp/forge-arenas'
  const mode = process.env.MODE || 'duel'
  fs.mkdirSync(out, { recursive: true })
  let bad = 0
  for (const id of process.env.ONLY?.split(',') ?? Object.keys(PREVIEW)) {
    const t0 = Date.now()
    const duel = { foe: 'water', rounds: 3, standoff: false, dojo: null }
    const { page, B, errors, close } = await startMatch({ map: id, mode, quality: process.env.QUALITY || (phone ? 'medium' : 'high'), port: 47441, ...(mode === 'stand' ? {} : { duel }) })
    const loadS = Math.round((Date.now() - t0) / 1000)
    await B(() => window.__bastions.advanceSim(1.5))
    await page.setViewportSize(SIZE)
    const views = (process.env.VIEWS || 'fight,wide,edge,low').split(',')
    for (const v of views) {
      if (v === 'preview') {
        await page.setViewportSize({ width: 640, height: 360 })
        await page.addStyleTag({ content: 'body > *:not(canvas):not(#app):not(#game) { visibility: hidden !important } #hud, #touch, button, [class*="ebm-"] { visibility: hidden !important } canvas { visibility: visible !important }' })
      }
      await B((cam) => { const H = window.__bastions; H.pinCamera(...(cam ?? [null])); return H.frameCost(3, !cam) }, v === 'preview' ? (PREVIEW[id] ?? VIEWS.wide) : VIEWS[v] ?? null)
      await page.screenshot({ path: `${out}/${id}-${mode}-${v}${phone ? '-phone' : ''}.png`, timeout: 120000 })
    }
    await page.setViewportSize({ width: 160, height: 90 })
    let ran = null
    if (process.env.RUN !== '0') {
      ran = await B(() => {
        const H = window.__bastions
        H.pinCamera(null)
        H.frameCost(2)
        const before = new Set(H.programList().map((x) => JSON.stringify(x)))
        const reach = []
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4
          H.warp(0, 0)
          H.setHealth(1)
          H.stillFoes(60)
          let far = 0
          H.hold({ forward: 1, yaw: a, sprint: true })
          for (let i = 0; i < 12; i++) { H.advanceSim(1); const p = H.snapshot().player; far = Math.max(far, Math.hypot(p.x, p.z)) }
          reach.push(Math.round(far))
        }
        H.hold({})
        const cost = H.frameCost(4)
        return { reach, compiled: H.programList().filter((x) => !before.has(JSON.stringify(x))).length, cost }
      })
      if (ran.compiled || Math.min(...ran.reach) < 14 || Math.max(...ran.reach) > 60) bad++
    }
    const arena = await B(() => window.__bastions.mapInfo().arena)
    if (errors.length) bad++
    console.log(errors.length || (ran && ran.compiled) ? 'FAIL' : 'PASS', id, mode, `loaded ${loadS} s`, JSON.stringify({ arena, ...ran }), 'errors', JSON.stringify([...new Set(errors)].slice(0, 6)))
    await close()
  }
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
