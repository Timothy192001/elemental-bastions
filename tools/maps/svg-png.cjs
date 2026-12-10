// usage: node tools/maps/svg-png.cjs in.svg out.png -- renders an SVG to a PNG with the pre-installed Chromium.
const { chromium } = require('playwright')
const { readFileSync } = require('node:fs')
;(async () => {
  const svg = readFileSync(process.argv[2], 'utf8')
  const w = Number(/width="([\d.]+)"/.exec(svg)[1])
  const h = Number(/height="([\d.]+)"/.exec(svg)[1])
  const b = await chromium.launch()
  const p = await b.newPage({ viewport: { width: Math.ceil(w), height: Math.ceil(h) } })
  await p.setContent(`<body style="margin:0">${svg}</body>`)
  await p.screenshot({ path: process.argv[3] })
  await b.close()
})()
