// Dev page (`npm run dev`): the planning map on its own. `?own=flame&foe=stone&level=4&squads=6&seed=3`. Not in the build.
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createPlanningMap, type AttackPlan, type Deployment } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (key: string, other: FactionId): FactionId => FACTION_IDS.find((f) => f === q.get(key)) ?? other
const num = (key: string, other: number): number => Number(q.get(key) ?? other)
const ended: { deployment: Deployment | null; plan: AttackPlan }[] = []
const map = createPlanningMap({
  onConfirm: (deployment, plan) => ended.push({ deployment, plan }),
  onCancel: (plan) => ended.push({ deployment: null, plan }),
})
const open = (saved?: unknown): void => map.open({
  seed: num('seed', 3), attacker: faction('own', 'flame'), defender: faction('foe', 'stone'), wallLevel: num('level', 4), turretLevel: num('level', 4),
  attackers: Array.from({ length: num('squads', 6) }, (_, i) => ({
    id: `own-${i}`, troops: [{ role: 'vanguard', tier: 1, count: 2 }, { role: 'ranged', tier: 2, count: 2 }, { role: 'breacher', tier: 1, count: 1 }, { role: 'shieldbearer', tier: 1, count: 1 }],
  })),
}, saved)
;(window as unknown as { planLab: unknown }).planLab = { map, ended, open }
open()
