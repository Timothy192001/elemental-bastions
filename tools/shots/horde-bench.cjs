// usage: node horde-bench.cjs [counts] -- how many horde soldiers a phone can carry (Fortress Siege, Tim 10 Dec:
// "as many enemies as possible where it could still work on the phone ... smooth"). Opens tools/horde-lab/ at
// 844x390 with the CPU slowed THROTTLE times (default 4, a mid phone), sets up each count, lets it charge the
// stand-in player for 3 s (FAR: the crowd's far level from this many m, 20 on a phone), then times 90 steps: the horde's rules (sim), preparing its draw (prep: crowd
// instances and weapons) and the render (swiftshader: CPU-drawn, so only a rough guide). PORT (47321).
const { chromium } = require('playwright')
const counts = (process.argv[2] || '120,220,320,420,520').split(',').map(Number)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/tools/horde-lab/`, { timeout: 180000 })
  await p.waitForFunction(() => window.lab, null, { timeout: 180000 })
  await p.evaluate(() => window.lab.load())
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE || 4) })
  for (const n of counts) {
    const r = await p.evaluate(([n, far]) => {
      const lab = window.lab
      if (far) lab.farFrom(far)
      lab.setup(n, 26)
      lab.charge()
      lab.run(3)
      lab.view([6, 9, -14], [0, 1, 16])
      lab.frame()
      return lab.bench(90)
    }, [n, Number(process.env.FAR || 0)])
    console.log(n, JSON.stringify(r))
  }
  console.log('errors', errors.length, errors.slice(0, 3))
  await b.close()
})()
