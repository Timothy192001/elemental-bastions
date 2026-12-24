// Who wears what: the four trades and the citizens on the two bodies of their faction, with their apron, stole and tools.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { takeBody, type Quality, type Wear } from './bodies.ts'
import { Crowd, looksFor, type Extra, type Shown } from './crowd.ts'
import { tradeMaterial } from './surfaces.ts'
import type { ActId, NpcRole } from './types.ts'
import { apron, stole, tool, type ToolId } from './wear.ts'

/** `at`: the act they hold their tools for; they put them away to talk. */
const WEARS: Readonly<Record<NpcRole, { wear: Wear; at?: ActId; tools: readonly ToolId[] }>> = {
  blacksmith: { wear: 'robes', at: 'hammer', tools: ['hammer', 'tongs'] },
  sergeant: { wear: 'gear', at: 'point', tools: ['baton'] },
  market: { wear: 'robes', at: 'ledger', tools: ['ledger', 'quill'] },
  scout: { wear: 'gear', at: 'lookout', tools: ['spyglass'] },
  citizen: { wear: 'robes', tools: [] },
}

export interface People {
  readonly group: THREE.Group
  update(dt: number, shown: readonly Shown[]): void
  info(): { draws: number; triangles: number }
  dispose(): void
}

/** Null when the fighters' files cannot be had. */
export async function makePeople(faction: FactionId, seed: number, roles: readonly NpcRole[], quality: Quality, shadows: boolean): Promise<People | null> {
  const wears = [...new Set(roles.map((r) => WEARS[r].wear))]
  const bodies = await Promise.all(wears.map((w) => takeBody(faction, w, quality)))
  if (bodies.some((b) => !b)) {
    for (const b of bodies) b?.release()
    return null
  }
  const looks = looksFor(seed, roles.length)
  const trade = tradeMaterial(faction)
  const group = new THREE.Group()
  group.name = 'npc-people'
  const crowds = wears.map((wear, w) => {
    const { body } = bodies[w]!
    const who = roles.map((_, i) => i).filter((i) => WEARS[roles[i]].wear === wear)
    const extras: Extra[] = []
    const rowsOf = (is: (i: number) => boolean): number[] => who.map((i, row) => (is(i) ? row : -1)).filter((r) => r >= 0)
    const smiths = rowsOf((i) => roles[i] === 'blacksmith')
    if (smiths.length) extras.push({ shape: apron(body), rows: smiths })
    const masters = rowsOf((i) => roles[i] === 'market')
    if (masters.length) extras.push({ shape: stole(body), rows: masters })
    for (const role of new Set(who.map((i) => roles[i]))) for (const id of WEARS[role].tools) extras.push({ shape: tool(id, body), rows: rowsOf((i) => roles[i] === role), during: WEARS[role].at })
    const crowd = new Crowd(body, who.map((i) => looks[i]), extras, trade.material, quality, shadows)
    group.add(crowd.group)
    return { crowd, who, shown: [] as Shown[] }
  })
  let gone = false
  return {
    group,
    update(dt, shown) {
      for (const c of crowds) {
        c.who.forEach((i, k) => { c.shown[k] = shown[i] })
        c.crowd.update(dt, c.shown)
      }
    },
    info: () => crowds.reduce((s, c) => { const i = c.crowd.info(); return { draws: s.draws + i.draws, triangles: s.triangles + i.triangles } }, { draws: 0, triangles: 0 }),
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const c of crowds) c.crowd.dispose()
      trade.dispose()
      for (const b of bodies) b!.release()
    },
  }
}
