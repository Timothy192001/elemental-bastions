import assert from 'node:assert/strict'
import { FACTION_COLORS } from '../bases/core/types.ts'
import { FACTION_SKIES } from '../game/faction-sky.ts'
import { SKIES, bounceColor, sunDirection } from '../game/sky.ts'
import { FACTION_TOKENS, PHONE_HUD, type Hex } from './faction-tokens.ts'

function luminance(hex: Hex): number {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function contrast(a: Hex, b: Hex): number {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// All string leaves in a faction are colors, including any future surface slots.
function checkLeaves(value: unknown, path: string): void {
  if (typeof value === 'string') assert.match(value, /^#[0-9a-f]{6}$/, path)
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) checkLeaves(child, path + '.' + key)
  } else assert.ok(Number.isFinite(value), path)
}

const hex = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0')
const displayHex = (rgb: number[]) => '#' + rgb.map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join('')
const factions = ['flame', 'gale', 'stone', 'tide'] as const
assert.deepEqual(Object.keys(FACTION_TOKENS).sort(), factions)
for (const id of factions) {
  const faction = FACTION_TOKENS[id]
  checkLeaves(faction, id)
  const { materials, proportions, hud } = faction
  assert.deepEqual(Object.keys(materials).sort(), ['glow', 'ground', 'metal', 'primaryStone', 'trim'])
  for (const [slot, m] of Object.entries(materials)) {
    const name = id + '.' + slot
    assert.ok(m.roughness >= 0 && m.roughness <= 1, name + ' roughness')
    assert.ok(m.metalness >= 0 && m.metalness <= 1, name + ' metalness')
    assert.ok(Number.isFinite(m.emissiveIntensity) && m.emissiveIntensity >= 0, name + ' emission')
  }
  assert.ok(materials.glow.emissiveIntensity > 0 && materials.glow.emissive !== '#000000', id)
  for (const time of ['day', 'night'] as const) {
    const name = id + '.' + time
    const { lighting, fog, sky } = faction[time]
    for (const role of ['key', 'fill', 'rim', 'sun'] as const) {
      const { intensity, direction } = lighting[role]
      assert.ok(intensity > 0 && intensity <= 10, name + '.' + role)
      assert.equal(direction.length, 3)
      assert.ok(Math.abs(Math.hypot(...direction) - 1) < 1e-9 && direction[1] > 0, name + '.' + role)
    }
    assert.ok(lighting.fill.intensity < lighting.key.intensity && lighting.rim.direction[2] < 0, name)
    assert.ok(lighting.hemisphere.intensity > 0 && lighting.hemisphere.intensity <= 10, name)
    assert.ok(lighting.exposure > 0 && lighting.exposure <= 3 && lighting.envIntensity >= 0 && lighting.envIntensity <= 5, name)
    assert.ok(fog.near >= 0 && fog.far > fog.near, name)
    const ref = time === 'day' ? FACTION_SKIES[id] : SKIES.night
    assert.deepEqual(lighting.sun, { color: hex(ref.sunColor), intensity: ref.sunIntensity, direction: sunDirection(ref) }, name)
    assert.deepEqual(lighting.hemisphere, { sky: hex(ref.hemiSky), ground: hex(ref.hemiGround), intensity: ref.hemiIntensity }, name)
    assert.equal(lighting.exposure, ref.exposure)
    assert.equal(lighting.envIntensity, ref.envIntensity)
    assert.deepEqual(fog, { color: hex(ref.fogColor), near: ref.fogNear, far: ref.fogFar }, name)
    assert.deepEqual(sky, {
      zenith: displayHex(ref.zenith), horizon: displayHex(ref.horizon), ground: displayHex(bounceColor(ref)), sun: hex(ref.sunColor),
    }, name)
  }
  for (const [key, ratio] of Object.entries(proportions)) assert.ok(ratio > 0, id + '.' + key)
  assert.ok(proportions.landmarkToWallHeight > proportions.secondaryToWallHeight && proportions.secondaryToWallHeight > 1)
  assert.ok(proportions.propToWallHeight < 1)
  assert.equal(hud.accent, hex(FACTION_COLORS[id].accent))
  assert.ok(contrast(hud.text, hud.panel) >= 4.5, id + ' HUD contrast')
}

interface Rect { x: number; y: number; width: number; height: number }

function overlap(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
}

const { minTouchPx, gapPx, layouts, safeArea } = PHONE_HUD
assert.ok(minTouchPx >= 44 && gapPx >= 8)
for (const edge of ['top', 'right', 'bottom', 'left'] as const) assert.equal(safeArea[edge], `env(safe-area-inset-${edge})`)
for (const [layout, w, h] of [[layouts.landscape, 844, 390], [layouts.portrait, 390, 844]] as const) {
  const { zones, insetFloor: pad } = layout
  assert.deepEqual([layout.width, layout.height], [w, h])
  for (const inset of Object.values(pad)) assert.ok(inset >= 0)
  assert.equal(zones.factions.columns * zones.factions.rows, 4)
  assert.ok(zones.baseMenu.columns * zones.baseMenu.rows >= 6)
  assert.ok(zones.actions.columns * zones.actions.rows >= 8)
  const entries = Object.entries(zones)
  for (const [i, [name, rect]] of entries.entries()) {
    const label = w + 'px ' + name
    const { x, y, width, height, columns, rows } = rect
    assert.ok(x >= pad.left && x + width <= w - pad.right, label)
    assert.ok(y >= pad.top && y + height <= h - pad.bottom, label)
    for (const [size, count] of [[width, columns], [height, rows]]) {
      assert.ok(Number.isInteger(count) && count > 0, label)
      assert.ok(size >= minTouchPx * count + gapPx * (count - 1), label + ' target size')
    }
    for (const [other, b] of entries.slice(i + 1)) {
      assert.ok(!overlap(rect, b, gapPx), label + ' must clear ' + other)
    }
  }
}

// Use the local standalone-test convention with types: [] in tsconfig.
const fs = (await import('node:fs' as string)) as {
  readFileSync(path: URL, encoding: 'utf8'): string
  readdirSync(path: URL): string[]
}
const docs = new URL('../../docs/art-direction/', import.meta.url)
const files = fs.readdirSync(docs).filter(name => name.endsWith('.md'))
assert.ok(files.includes('MASTER_VISUAL_SPEC.md'))
const forbidden = new RegExp(['ava' + 'tar', 'bend' + 'er', 'bend' + 'ing'].join('|'), 'i')
for (const url of [new URL('./faction-tokens.ts', import.meta.url), new URL(import.meta.url), ...files.map(name => new URL(name, docs))]) {
  assert.ok(!forbidden.test(fs.readFileSync(url, 'utf8')), 'Terminology in ' + url.pathname)
}

console.log('PASS — 4 factions, 8 lighting presets, HUD contrast, 2 phone layouts and terminology')
