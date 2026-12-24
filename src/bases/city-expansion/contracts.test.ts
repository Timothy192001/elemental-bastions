// Where one module of this folder copied a list from another, so that neither has to know the other: do they still agree?
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import { PIECES, type PieceKind } from './base-builder/catalog.ts'
import { MAX_PIECES, PLOT_HALF, layoutProblems, starterLayout } from './base-builder/layout-state.ts'
import { BLUEPRINT, BLUEPRINT_KINDS, cloneLayoutToFaction, fitBlueprint, layoutFault } from './base-blueprints-share/blueprint.ts'
import { decodeBlueprint, encodeBlueprint } from './base-blueprints-share/code.ts'
import { GOODS } from './market-economy-live/goods.ts'
import { packItem } from './marketplace/goods.ts'

// Blueprints hold every piece the builder can place, and no other. (New pieces go at the END of BLUEPRINT_KINDS.)
assert.deepEqual([...BLUEPRINT_KINDS].sort(), (Object.keys(PIECES) as PieceKind[]).sort())
assert.equal(BLUEPRINT.maxPieces, MAX_PIECES)
assert.deepEqual([...BLUEPRINT.plotHalf], [...PLOT_HALF])

// A builder's city comes back from its code piece for piece, and copies and fits keep the builder's own rules.
const pieces = (l: { pieces: readonly { kind: string; x: number; z: number; turn: number; level: number }[] }): string[] =>
  l.pieces.map((p) => [p.kind, p.x, p.z, p.turn, p.level].join()).sort()
for (const faction of FACTION_IDS) for (let seed = 1; seed <= 12; seed++) {
  const city = starterLayout(faction, seed)
  assert.equal(layoutFault(city), null)
  const read = decodeBlueprint(encodeBlueprint({ name: 'City', layout: city }))
  if (!read.ok) throw new Error(`${faction} ${seed}: ${read.reason}`)
  assert.deepEqual(pieces(read.blueprint.layout), pieces(city))
  for (const other of FACTION_IDS) {
    const copy = cloneLayoutToFaction(city, other)
    assert.equal(copy.faction, other)
    assert.deepEqual(layoutProblems(copy), [])
    assert.deepEqual(layoutProblems(fitBlueprint(starterLayout(other, seed + 1), copy).layout), [])
  }
}

// Whatever a caravan sells (but essence, which goes to the purse) the Marketplace's pack knows.
for (const g of Object.values(GOODS)) if (g.id !== 'essence') assert.ok(packItem(g.id), `the pack does not know ${g.id}`)

console.log('city-expansion contracts: ok')
