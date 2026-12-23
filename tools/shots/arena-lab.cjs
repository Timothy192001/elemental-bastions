// usage: node arena-lab.cjs [outDir] -- quick pictures of the Map Forge arenas in tools/arena-lab (no game around them).
// env PORT (the dev server), ONLY (comma list of folders), VIEWS (names below; a0, a45 .. a315 look out from the middle), TIER, W / H, TOUCH=1, DROP=1 (what stays
// on the graphics card after an arena is disposed of).
const { chromium } = require('playwright')
const fs = require('fs')
const VIEWS = {
  fight: [[0.8, 2.9, -7], [0, 1.6, 6]], wide: [[-30, 12, -40], [4, 0, 12]], edge: [[-8, 2, 2], [24, 5, 40]], low: [[12, 1.2, -8], [-30, 5, 20]],
  back: [[4, 2.6, 16], [-6, 3, -40]], top: [[0, 110, -80], [0, 0, 0]], near: [[2.2, 1.5, 9], [0, 0, 13]], ...Object.fromEntries([0, 45, 90, 135, 180, 225, 270, 315].map((a) => [`a${a}`, [[0, 3, 0], [Math.sin((a * Math.PI) / 180) * 30, 5, Math.cos((a * Math.PI) / 180) * 30]]])),
  prop: [[-15, 1.9, 15], [-29, 2.6, 27]], sea: [[0, 3, 30], [6, 1, 80]],
}
;(async () => {
  const out = process.argv[2] || '/tmp/arena-lab'
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const only = (process.env.ONLY || 'volcanic-basalt-ridge,coastal-tide-temple,alpine-wind-sanctuary').split(',')
  await Promise.all(only.map(async (id) => {
    const touch = process.env.TOUCH === '1'
    const p = await b.newPage({ viewport: { width: Number(process.env.W || 960), height: Number(process.env.H || 540) }, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    p.on('pageerror', (e) => console.log(id, 'ERROR', e.message))
    p.on('console', (m) => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) console.log(id, m.text().slice(0, 1800)) })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/tools/arena-lab/?still&arena=${id}&tier=${process.env.TIER || 'high'}`)
    await p.waitForFunction(() => window.lab?.ready, null, { timeout: 90000 })
    for (const v of (process.env.VIEWS || 'fight,wide,edge,low').split(',')) {
      const info = await p.evaluate(([from, to]) => window.lab.view(from, to), VIEWS[v])
      await p.screenshot({ path: `${out}/${id}-${v}.png` })
      console.log(id, v, JSON.stringify(info))
    }
    if (process.env.DROP) console.log(id, 'left', JSON.stringify(await p.evaluate(() => window.lab.drop())))
    await p.close()
  }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
