// Pictures of Trial 2's bending moves from tools/bend-lab (dev server on PORT). Env: PORT (47321), W / H (960x540),
// POST=low|medium|high (through the game's picture pipeline), BODIES=0 (plain posts instead of the captains: much quicker), OUT (shots), LABEL.
// Args: one or more specs "move@mark+0.2,mark+0.5[/cam][?json options of lab.play]", for example
//   node tools/shots/bend-lab.cjs 'stone-wall@rise+0.05,rise+0.3/back?{"foe":7}' 'ice-wall@rise+0.2,freeze+0.1/side'
// Output <OUT>/bend-<label>-<move>-<cam>-<n>.png
const { chromium } = require('playwright')
;(async () => {
  const E = process.env
  const port = E.PORT || 47321
  const out = E.OUT || 'shots'
  require('fs').mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const W = Number(E.W || 960), H = Number(E.H || 540)
  const p = await b.newPage({ viewport: { width: W, height: H } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  p.setDefaultTimeout(240000)
  await p.goto(`http://127.0.0.1:${port}/tools/bend-lab/?w=${W}&h=${H}${E.POST ? `&post=${E.POST}` : ""}`)
  await p.waitForFunction(() => window.ready, null, { timeout: 240000 })
  if (E.BODIES !== '0') await p.evaluate(() => window.lab.bodies())
  console.log('looks', JSON.stringify(await p.evaluate(() => [window.lab.looks(), window.lab.errors])))
  for (const spec of process.argv.slice(2)) {
    const [, move, marks, cam, opts] = /^([\w-]+)@([^/?]+)(?:\/([\w-]+))?(?:\?(.*))?$/.exec(spec)
    await p.evaluate(([m, c, o]) => { window.lab.play(m, o); window.lab.cam(c) }, [move, cam || 'back', opts ? JSON.parse(opts) : {}])
    let n = 0
    for (const at of marks.split(',')) {
      const [mark, after] = at.split('+')
      const info = await p.evaluate(([m, a]) => { window.lab.to(m, a); return window.lab.draw() }, [mark, Number(after || 0)])
      const file = `${out}/bend-${E.LABEL || 'a'}-${move}-${cam || 'back'}-${n++}.png`
      await p.screenshot({ path: file })
      console.log(file, at, JSON.stringify(info))
    }
  }
  console.log(JSON.stringify({ errors }))
  await b.close()
})()
