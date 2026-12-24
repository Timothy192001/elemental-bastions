// The skill trees: per faction three branches (hero moves, squad tactics, base and passive perks), what may be
// unlocked when, taking skills back, and what the unlocked ones add up to. Pure: no DOM, no Three, no storage.
// Tests in skills.test.ts.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

export type SkillBranch = 'hero' | 'squad' | 'base'

export const SKILL_BRANCHES: readonly SkillBranch[] = ['hero', 'squad', 'base']

export const BRANCH_NAMES: Readonly<Record<SkillBranch, string>> = {
  hero: 'Hero Combat Moves',
  squad: 'Squad Formations & Siege Tactics',
  base: 'Base & Passive Perks',
}

/** What a squad can be ordered to do once it knows how. */
export type TacticId = 'shield-march' | 'flank' | 'breach' | 'assault'

/** The most each bonus may ever come to, in percent. Every bonus is "higher is better". */
export const BONUS_CAPS = {
  /** Damage the hero deals. */
  heroDamage: 10,
  /** The hero's full health. */
  heroHealth: 10,
  /** Taken off the hero's cool-downs. */
  cooldownCut: 10,
  /** The hero's stamina pool. */
  stamina: 20,
  /** How fast hero and squad heal. */
  healing: 20,
  /** Taken off the damage a squad takes. */
  squadDefense: 20,
  /** A squad's marching speed. */
  squadSpeed: 10,
  /** Damage a squad deals to fighters. */
  squadDamage: 10,
  /** Damage hero and squad deal to gates, walls and towers. */
  siegeDamage: 20,
  /** Health of your own gates, walls and towers. */
  baseDefense: 20,
  /** Gold and essence your base brings in. */
  income: 20,
} as const

export type BonusId = keyof typeof BONUS_CAPS

export const BONUS_IDS = Object.keys(BONUS_CAPS) as readonly BonusId[]

/** Every bonus as a share: 0.08 = 8%. */
export type SkillBonuses = Record<BonusId, number>

export interface SkillNode {
  id: string
  faction: FactionId
  branch: SkillBranch
  name: string
  text: string
  /** Skill points. */
  cost: number
  /** Ids of the skills that must all be unlocked first. */
  requires: readonly string[]
  /** The game's own id of the move this teaches (hero branch). */
  moveId?: string
  /** The order this teaches a squad. */
  tactic?: TacticId
  /** What it adds for good, in percent. */
  bonuses?: Readonly<Partial<Record<BonusId, number>>>
}

type Unlocks = Pick<SkillNode, 'moveId' | 'tactic' | 'bonuses'>
type Row = readonly [name: string, text: string, unlocks: Unlocks]
type Five = readonly [Row, Row, Row, Row, Row]

/** Every branch has the same shape, so no faction pays more than another: a root, two arms, and a last skill that
 *  needs both. The last squad tactic also asks for the hero's first signature move. */
const SHAPE: readonly { cost: number; requires: readonly number[] }[] = [
  { cost: 1, requires: [] },
  { cost: 1, requires: [1] },
  { cost: 2, requires: [1] },
  { cost: 2, requires: [2] },
  { cost: 3, requires: [3, 4] },
]

const skillId = (faction: FactionId, branch: SkillBranch, n: number): string => `${faction}-${branch}-${n}`

function grow(faction: FactionId, rows: Readonly<Record<SkillBranch, Five>>): readonly SkillNode[] {
  return SKILL_BRANCHES.flatMap((branch) =>
    rows[branch].map(([name, text, unlocks], i): SkillNode => {
      const requires = SHAPE[i].requires.map((n) => skillId(faction, branch, n))
      if (branch === 'squad' && i === 4) requires.push(skillId(faction, 'hero', 3))
      return { id: skillId(faction, branch, i + 1), faction, branch, name, text, cost: SHAPE[i].cost, requires, ...unlocks }
    }),
  )
}

export const SKILL_TREES: Readonly<Record<FactionId, readonly SkillNode[]>> = {
  stone: grow('stone', {
    hero: [
      ['Splitstone', 'Tear a stone from the ground and throw it in two halves.', { moveId: 'splitstone' }],
      ['Mountain Spikes', 'Raise a row of spikes under the enemy.', { moveId: 'mountain-spikes' }],
      ['Stone Jaws', 'Two slabs rise and snap shut on whoever stands between them.', { moveId: 'stone-jaws' }],
      ['Falling Mountain', 'Call a boulder down from the sky.', { moveId: 'falling-mountain' }],
      ['Magma Rift', 'Open a burning crack in the ground.', { moveId: 'magma-rift' }],
    ],
    squad: [
      ['Bulwark March', 'Shields locked, the squad walks slowly into arrows.', { tactic: 'shield-march', bonuses: { squadDefense: 6 } }],
      ['Twin Landslide', 'The squad splits and closes in from both sides.', { tactic: 'flank', bonuses: { squadSpeed: 4 } }],
      ['Gatecracker', 'Rams and hammers work together on one gate.', { tactic: 'breach', bonuses: { siegeDamage: 8 } }],
      ['Rooted Ranks', 'Soldiers who hold their ground are harder to hurt.', { bonuses: { squadDefense: 8 } }],
      ['Walking Fortress', 'The whole squad moves on the walls as one block.', { tactic: 'assault', bonuses: { squadDefense: 6, siegeDamage: 6 } }],
    ],
    base: [
      ['Deep Foundations', 'Your walls stand on bedrock.', { bonuses: { baseDefense: 6 } }],
      ['Quarry Rights', 'Good stone sells well.', { bonuses: { income: 8 } }],
      ['Granite Skin', 'Your hero takes more to bring down.', { bonuses: { heroHealth: 4 } }],
      ['Patient Breath', 'Your hero tires later.', { bonuses: { stamina: 8 } }],
      ['Keystone', 'Hero and base hold each other up.', { bonuses: { baseDefense: 6, heroHealth: 3 } }],
    ],
  }),
  tide: grow('tide', {
    hero: [
      ['Water Jet', 'A hard stream that pushes the enemy back.', { moveId: 'water-jet' }],
      ['Frost Nova', 'A ring of cold that chills everyone near.', { moveId: 'frost-nova' }],
      ['Serpent Tide', 'A river in the shape of a serpent hunts the enemy.', { moveId: 'serpent-tide' }],
      ['Hail of Lances', 'Ice lances rain down where you point.', { moveId: 'hail-lances' }],
      ['Maelstrom', 'A whirlpool drags everyone in.', { moveId: 'maelstrom' }],
    ],
    squad: [
      ['Shell March', 'Round shields overlap like scales on the way in.', { tactic: 'shield-march', bonuses: { squadDefense: 6 } }],
      ['Undertow', 'The middle gives way while the ends wrap round.', { tactic: 'flank', bonuses: { squadSpeed: 4 } }],
      ['Floodgate', 'Water in every crack, then one hard push.', { tactic: 'breach', bonuses: { siegeDamage: 8 } }],
      ['Mending Line', 'The hurt step back and are healed while others step up.', { bonuses: { healing: 8 } }],
      ['Spring Tide', 'Wave after wave of soldiers, each quicker than the last.', { tactic: 'assault', bonuses: { squadSpeed: 3, siegeDamage: 6 } }],
    ],
    base: [
      ['Clear Springs', 'Fresh water in the yard heals everyone sooner.', { bonuses: { healing: 6 } }],
      ['Harbor Trade', 'Boats bring in goods every day.', { bonuses: { income: 8 } }],
      ['Deep Reserves', 'Your hero has more to give.', { bonuses: { heroHealth: 4 } }],
      ['Moat Works', 'Wide water keeps rams away from the walls.', { bonuses: { baseDefense: 8 } }],
      ['Steady Current', 'One move flows into the next.', { bonuses: { healing: 6, cooldownCut: 3 } }],
    ],
  }),
  flame: grow('flame', {
    hero: [
      ['Fireball', 'Gather fire between your hands and throw it.', { moveId: 'fire-ball' }],
      ['Blazing Crescent', 'An open hand sweeps a blade of fire.', { moveId: 'fire-arc' }],
      ['Twin Dragons', 'Two streams of fire wind round each other.', { moveId: 'twin-dragons' }],
      ['Ball Lightning', 'A slow, crackling ball that strikes whoever is near.', { moveId: 'ball-lightning' }],
      ['Fire Whirl', 'A burning whirlwind crosses the field.', { moveId: 'fire-whirl' }],
    ],
    squad: [
      ['Ember March', 'Hot iron shields to the front, torches behind.', { tactic: 'shield-march', bonuses: { squadDefense: 6 } }],
      ['Wildfire', 'The squad spreads round both sides like fire in dry grass.', { tactic: 'flank', bonuses: { squadSpeed: 4 } }],
      ['Slag Breach', 'Heat the hinges, then break them.', { tactic: 'breach', bonuses: { siegeDamage: 8 } }],
      ['Forge Drill', 'Every soldier strikes harder.', { bonuses: { squadDamage: 4 } }],
      ['Crucible', 'Everyone goes for the breach at once.', { tactic: 'assault', bonuses: { squadDamage: 3, siegeDamage: 6 } }],
    ],
    base: [
      ['Banked Coals', 'Your hero keeps a fire in reserve.', { bonuses: { stamina: 6 } }],
      ['Night Forges', 'The smithies never go cold.', { bonuses: { income: 8 } }],
      ['Tempered Edge', 'Your hero hits harder.', { bonuses: { heroDamage: 4 } }],
      ['Watch Fires', 'No one comes near your walls unseen.', { bonuses: { baseDefense: 8 } }],
      ['White Heat', 'Your hero burns hotter, and for longer.', { bonuses: { heroDamage: 3, stamina: 6 } }],
    ],
  }),
  gale: grow('gale', {
    hero: [
      ['Gale Push', 'A wall of wind sweeps the enemy off their spot.', { moveId: 'air-push' }],
      ['Wind Blade', 'A thin, fast edge of wind.', { moveId: 'air-blade' }],
      ['Downburst', 'The sky drops on the enemy.', { moveId: 'downburst' }],
      ['Sky Prison', 'Wind lifts the enemy and holds them there.', { moveId: 'sky-prison' }],
      ['Thunderclap', 'Clap your hands, and the air itself strikes.', { moveId: 'thunderclap' }],
    ],
    squad: [
      ['Windbreak March', 'Light shields lean into the wind and turn arrows aside.', { tactic: 'shield-march', bonuses: { squadDefense: 6 } }],
      ['Crosswind', 'Runners reach both sides before the enemy can turn.', { tactic: 'flank', bonuses: { squadSpeed: 4 } }],
      ['Pressure Breach', 'Air packed behind a gate until it bursts.', { tactic: 'breach', bonuses: { siegeDamage: 8 } }],
      ['Light Step Drill', 'Quick feet find the openings.', { bonuses: { squadDamage: 4 } }],
      ['Stormfront', 'The squad strikes, is gone, and strikes again.', { tactic: 'assault', bonuses: { squadSpeed: 3, squadDamage: 3 } }],
    ],
    base: [
      ['Long Lungs', 'Your hero runs and fights for longer.', { bonuses: { stamina: 6 } }],
      ['High Road Trade', 'Caravans take the ridge road to your gate.', { bonuses: { income: 8 } }],
      ['Quick Hands', 'Your hero is ready again sooner.', { bonuses: { cooldownCut: 4 } }],
      ['Signal Kites', 'The walls know what is coming long before it is there.', { bonuses: { baseDefense: 8 } }],
      ['Second Wind', 'A short rest does the work of a long one.', { bonuses: { cooldownCut: 3, healing: 6 } }],
    ],
  }),
}

const NODES: ReadonlyMap<string, SkillNode> = new Map(FACTION_IDS.flatMap((f) => SKILL_TREES[f]).map((n) => [n.id, n]))

export const getSkill = (id: string): SkillNode | undefined => NODES.get(id)

/** What is wrong with a tree, one line each; empty when it is sound. */
export function treeProblems(nodes: readonly SkillNode[]): string[] {
  const out: string[] = []
  const byId = new Map<string, SkillNode>()
  for (const n of nodes) {
    if (byId.has(n.id)) out.push(`${n.id}: used twice`)
    byId.set(n.id, n)
  }
  for (const n of nodes) {
    if (!Number.isInteger(n.cost) || n.cost < 1) out.push(`${n.id}: cost ${n.cost}`)
    for (const r of n.requires) {
      const before = byId.get(r)
      if (!before) out.push(`${n.id}: needs ${r}, which is not in the tree`)
      else if (before.faction !== n.faction) out.push(`${n.id}: needs ${r} of another faction`)
    }
  }
  // Take away whatever waits for nothing still there, again and again. What is left is in a cycle or behind one.
  const left = new Set(byId.keys())
  for (let went = true; went; ) {
    went = false
    for (const id of left) {
      if (byId.get(id)!.requires.some((r) => left.has(r))) continue
      left.delete(id)
      went = true
    }
  }
  if (left.size) out.push(`goes in circles: ${[...left].join(', ')}`)
  return out
}

/** One player's tree. Plain data, ready to be saved. Never changed in place. */
export interface SkillState {
  readonly faction: FactionId
  /** Skill points not spent yet. */
  readonly points: number
  /** Ids, in the order they were unlocked. */
  readonly unlocked: readonly string[]
}

const wholePoints = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(v))) : 0

export function newSkillState(faction: FactionId, points = 0): SkillState {
  return { faction, points: wholePoints(points), unlocked: [] }
}

export type UnlockBlock = 'unknown' | 'other-faction' | 'already' | 'needs-skill' | 'needs-points'

/** Why a skill cannot be unlocked now, or null if it can. */
export function unlockBlock(nodeId: string, state: SkillState): UnlockBlock | null {
  const node = getSkill(nodeId)
  if (!node) return 'unknown'
  if (node.faction !== state.faction) return 'other-faction'
  if (state.unlocked.includes(nodeId)) return 'already'
  if (!node.requires.every((r) => state.unlocked.includes(r))) return 'needs-skill'
  return state.points >= node.cost ? null : 'needs-points'
}

export const canUnlock = (nodeId: string, state: SkillState): boolean => unlockBlock(nodeId, state) === null

/** The state with the skill unlocked and paid for; the very same state if it cannot be. */
export function unlockSkill(nodeId: string, state: SkillState): SkillState {
  if (!canUnlock(nodeId, state)) return state
  return { ...state, points: state.points - getSkill(nodeId)!.cost, unlocked: [...state.unlocked, nodeId] }
}

export const spentPoints = (state: SkillState): number =>
  state.unlocked.reduce((sum, id) => sum + (getSkill(id)?.cost ?? 0), 0)

/** Only these skills, less any that no longer have what they need; every other one's points come back. */
function keepOnly(state: SkillState, ids: readonly string[]): SkillState {
  let unlocked = ids
  for (let before = -1; before !== unlocked.length; ) {
    before = unlocked.length
    unlocked = unlocked.filter((id) => getSkill(id)!.requires.every((r) => unlocked.includes(r)))
  }
  const kept = { ...state, unlocked }
  return { ...kept, points: state.points + spentPoints(state) - spentPoints(kept) }
}

/** Take back every skill, or one branch (with whatever in the others needed it), for all the points they cost. */
export function respec(state: SkillState, branch?: SkillBranch): SkillState {
  return keepOnly(state, branch ? state.unlocked.filter((id) => getSkill(id)?.branch !== branch) : [])
}

/** A stored value made safe for this faction: unknown, repeated and other factions' skills go, and skills without
 *  what they need are taken back for their points. */
export function normalizeSkillState(value: unknown, faction: FactionId): SkillState {
  const v = (typeof value === 'object' && value !== null ? value : {}) as { points?: unknown; unlocked?: unknown }
  const ids = Array.isArray(v.unlocked) ? [...new Set<unknown>(v.unlocked)] : []
  const unlocked = ids.filter((id): id is string => typeof id === 'string' && getSkill(id)?.faction === faction)
  return keepOnly({ faction, points: wholePoints(v.points), unlocked }, unlocked)
}

/** What a set of skills adds up to, each bonus held at its cap. */
export function sumBonuses(nodes: readonly Pick<SkillNode, 'bonuses'>[]): SkillBonuses {
  const out = {} as SkillBonuses
  for (const id of BONUS_IDS) {
    // whole percents are added first, so 3% + 4% is exactly 0.07
    const percent = nodes.reduce((sum, n) => sum + (n.bonuses?.[id] ?? 0), 0)
    out[id] = Math.min(BONUS_CAPS[id], Math.max(0, percent)) / 100
  }
  return out
}

const unlockedNodes = (state: SkillState): SkillNode[] => state.unlocked.flatMap((id) => getSkill(id) ?? [])

export const passiveBonuses = (state: SkillState): SkillBonuses => sumBonuses(unlockedNodes(state))

/** The game's ids of the moves the hero has learned. */
export const learnedMoves = (state: SkillState): string[] => unlockedNodes(state).flatMap((n) => n.moveId ?? [])

/** The orders the squads have learned. */
export const learnedTactics = (state: SkillState): TacticId[] => unlockedNodes(state).flatMap((n) => n.tactic ?? [])
