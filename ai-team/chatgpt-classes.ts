export type ClassId = 'trooper' | 'heavy' | 'scout' | 'medic' | 'engineer'

export interface AbilityDef {
  id: string
  name: string
  cooldown: number
  duration: number
  description: string
}

export interface ClassDef {
  id: ClassId
  name: string
  blurb: string
  maxHp: number
  moveSpeed: number
  damage: number
  attackRange: number
  attackCooldown: number
  ability: AbilityDef
}

interface AbilityTuning {
  cooldown: number
  duration: number
  damageMultiplier?: number
  radius?: number
  knockback?: number
  speedMultiplier?: number
  healPerSecond?: number
  wallHealth?: number
  placementOffset?: number
}

interface ClassTuning {
  maxHp: number
  moveSpeed: number
  damage: number
  attackRange: number
  attackCooldown: number
  ability: AbilityTuning
}

export const CLASS_TUNING: Record<ClassId, ClassTuning> = {
  trooper: {
    maxHp: 145,
    moveSpeed: 5.4,
    damage: 25,
    attackRange: 36,
    attackCooldown: 0.72,
    ability: { cooldown: 15, duration: 6, damageMultiplier: 1.35 },
  },
  heavy: {
    maxHp: 190,
    moveSpeed: 4.2,
    damage: 23,
    attackRange: 30,
    attackCooldown: 1,
    ability: { cooldown: 25, duration: 2.5, radius: 12, knockback: 18 },
  },
  scout: {
    maxHp: 105,
    moveSpeed: 7.8,
    damage: 17,
    attackRange: 44,
    attackCooldown: 0.58,
    ability: { cooldown: 18, duration: 1.2, speedMultiplier: 2.4 },
  },
  medic: {
    maxHp: 160,
    moveSpeed: 5,
    damage: 15,
    attackRange: 28,
    attackCooldown: 0.7,
    ability: { cooldown: 22, duration: 8, radius: 10, healPerSecond: 9 },
  },
  engineer: {
    maxHp: 150,
    moveSpeed: 4.8,
    damage: 19,
    attackRange: 34,
    attackCooldown: 0.85,
    ability: { cooldown: 30, duration: 12, wallHealth: 120, placementOffset: 5 },
  },
}

const ABILITY_TEXT: Record<ClassId, Omit<AbilityDef, 'cooldown' | 'duration'>> = {
  trooper: {
    id: 'rally',
    name: 'Rally',
    description: 'Briefly boost your damage.',
  },
  heavy: {
    id: 'shockwave',
    name: 'Shockwave',
    description: 'Knock nearby enemies back.',
  },
  scout: {
    id: 'dash',
    name: 'Dash',
    description: 'Burst forward at high speed.',
  },
  medic: {
    id: 'mend',
    name: 'Mend',
    description: 'Heal yourself and nearby allies over time.',
  },
  engineer: {
    id: 'barricade',
    name: 'Barricade',
    description: 'Request a temporary wall at your position.',
  },
}

export const CLASS_DEFS: Record<ClassId, ClassDef> = {
  trooper: {
    id: 'trooper',
    name: 'Rifle Trooper',
    blurb: 'A reliable frontline fighter with a quick, hard-hitting rifle.',
    ...CLASS_TUNING.trooper,
    ability: {
      ...ABILITY_TEXT.trooper,
      cooldown: CLASS_TUNING.trooper.ability.cooldown,
      duration: CLASS_TUNING.trooper.ability.duration,
    },
  },
  heavy: {
    id: 'heavy',
    name: 'Heavy Gunner',
    blurb: 'Built to endure punishment and break enemy formations.',
    ...CLASS_TUNING.heavy,
    ability: {
      ...ABILITY_TEXT.heavy,
      cooldown: CLASS_TUNING.heavy.ability.cooldown,
      duration: CLASS_TUNING.heavy.ability.duration,
    },
  },
  scout: {
    id: 'scout',
    name: 'Scout',
    blurb: 'A fast, long-range skirmisher that strikes and repositions.',
    ...CLASS_TUNING.scout,
    ability: {
      ...ABILITY_TEXT.scout,
      cooldown: CLASS_TUNING.scout.ability.cooldown,
      duration: CLASS_TUNING.scout.ability.duration,
    },
  },
  medic: {
    id: 'medic',
    name: 'Field Medic',
    blurb: 'Keeps the squad fighting with steady nearby healing.',
    ...CLASS_TUNING.medic,
    ability: {
      ...ABILITY_TEXT.medic,
      cooldown: CLASS_TUNING.medic.ability.cooldown,
      duration: CLASS_TUNING.medic.ability.duration,
    },
  },
  engineer: {
    id: 'engineer',
    name: 'Combat Engineer',
    blurb: 'A flexible defender who can raise a temporary barricade.',
    ...CLASS_TUNING.engineer,
    ability: {
      ...ABILITY_TEXT.engineer,
      cooldown: CLASS_TUNING.engineer.ability.cooldown,
      duration: CLASS_TUNING.engineer.ability.duration,
    },
  },
}

export type AbilityRequest =
  | { type: 'rally'; damageMultiplier: number; duration: number }
  | { type: 'shockwave'; radius: number; knockback: number; duration: number }
  | { type: 'dash'; speedMultiplier: number; duration: number }
  | { type: 'mend'; radius: number; healPerSecond: number; duration: number }
  | {
      type: 'build_wall'
      x: number
      z: number
      yaw: number
      health: number
      duration: number
    }

export function createAbilityRequest(
  classId: ClassId,
  position: { x: number; z: number; yaw: number },
): AbilityRequest {
  const tuning = CLASS_TUNING[classId].ability

  switch (classId) {
    case 'trooper':
      return {
        type: 'rally',
        damageMultiplier: tuning.damageMultiplier!,
        duration: tuning.duration,
      }
    case 'heavy':
      return {
        type: 'shockwave',
        radius: tuning.radius!,
        knockback: tuning.knockback!,
        duration: tuning.duration,
      }
    case 'scout':
      return {
        type: 'dash',
        speedMultiplier: tuning.speedMultiplier!,
        duration: tuning.duration,
      }
    case 'medic':
      return {
        type: 'mend',
        radius: tuning.radius!,
        healPerSecond: tuning.healPerSecond!,
        duration: tuning.duration,
      }
    case 'engineer': {
      const offset = tuning.placementOffset!
      return {
        type: 'build_wall',
        x: position.x + Math.sin(position.yaw) * offset,
        z: position.z + Math.cos(position.yaw) * offset,
        yaw: position.yaw,
        health: tuning.wallHealth!,
        duration: tuning.duration,
      }
    }
  }
}

export class AbilityState {
  private readonly ability: AbilityDef
  private lastUsedAt: number | null = null

  constructor(classId: ClassId) {
    this.ability = CLASS_DEFS[classId].ability
  }

  tryUse(now: number): boolean {
    if (!Number.isFinite(now) || this.cooldownLeft(now) > 0) return false
    this.lastUsedAt = now
    return true
  }

  isActive(now: number): boolean {
    if (this.lastUsedAt === null || !Number.isFinite(now)) return false
    return (
      now >= this.lastUsedAt &&
      now < this.lastUsedAt + this.ability.duration
    )
  }

  cooldownLeft(now: number): number {
    if (this.lastUsedAt === null || !Number.isFinite(now)) return 0
    return Math.max(
      0,
      this.ability.cooldown - (now - this.lastUsedAt),
    )
  }

  fraction(now: number): number {
    if (this.lastUsedAt === null || !Number.isFinite(now)) return 1
    if (this.ability.cooldown <= 0) return 1

    const elapsed = now - this.lastUsedAt
    return Math.min(1, Math.max(0, elapsed / this.ability.cooldown))
  }
}

export function botPickClass(
  teamCounts: Record<ClassId, number>,
  seed: number,
): ClassId {
  let minimum = Infinity

  for (const classId of Object.keys(CLASS_DEFS) as ClassId[]) {
    const count = Number.isFinite(teamCounts[classId])
      ? teamCounts[classId]
      : 0
    if (count < minimum) minimum = count
  }

  let tiedCount = 0
  for (const classId of Object.keys(CLASS_DEFS) as ClassId[]) {
    const count = Number.isFinite(teamCounts[classId])
      ? teamCounts[classId]
      : 0
    if (count === minimum) tiedCount += 1
  }

  const numericSeed = Number.isFinite(seed) ? Math.trunc(seed) : 0
  let hash = Math.imul(numericSeed | 0, 0x45d9f3b)
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b)
  hash = (hash ^ (hash >>> 16)) >>> 0

  let choice = hash % tiedCount
  for (const classId of Object.keys(CLASS_DEFS) as ClassId[]) {
    const count = Number.isFinite(teamCounts[classId])
      ? teamCounts[classId]
      : 0
    if (count !== minimum) continue
    if (choice === 0) return classId
    choice -= 1
  }

  return 'trooper'
}

let pickerStyle: HTMLStyleElement | undefined

function ensurePickerStyles(): void {
  if (pickerStyle?.isConnected) return

  const existing = document.getElementById('ebk-class-picker-css')
  if (existing instanceof HTMLStyleElement) {
    pickerStyle = existing
    return
  }

  const style = document.createElement('style')
  style.id = 'ebk-class-picker-css'
  style.textContent = `
    .ebk-overlay {
      position: fixed;
      inset: 0;
      z-index: 40;
      display: grid;
      place-items: center;
      overflow: auto;
      padding:
        max(12px, env(safe-area-inset-top))
        max(12px, env(safe-area-inset-right))
        max(12px, env(safe-area-inset-bottom))
        max(12px, env(safe-area-inset-left));
      background: rgba(8, 7, 6, 0.84);
      color: #f3e6c8;
      font-family: system-ui, sans-serif;
    }
    .ebk-panel {
      display: flex;
      flex-direction: column;
      width: min(1100px, 100%);
      max-height: 100%;
      min-height: 0;
      padding: clamp(14px, 3vw, 28px);
      border: 1px solid rgba(226, 184, 74, 0.45);
      border-radius: 18px;
      background: rgba(20, 17, 14, 0.97);
      box-shadow: 0 18px 60px rgba(0, 0, 0, 0.5);
    }
    .ebk-heading {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .ebk-title {
      margin: 0;
      color: #e2b84a;
      font: 600 clamp(26px, 5vw, 38px)/1.05 system-ui, sans-serif;
    }
    .ebk-subtitle {
      margin: 0;
      color: #cbbd9f;
      font-size: 13px;
    }
    .ebk-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 2px;
    }
    .ebk-card {
      display: grid;
      align-content: start;
      gap: 8px;
      min-width: 0;
      min-height: 44px;
      padding: 12px;
      border: 1px solid rgba(243, 230, 200, 0.2);
      border-radius: 12px;
      background: rgba(255, 244, 220, 0.035);
      color: inherit;
      text-align: left;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ebk-card[aria-pressed="true"] {
      border-color: var(--ebk-accent, #e2b84a);
      background: color-mix(in srgb, var(--ebk-accent, #e2b84a) 13%, #14110e);
      box-shadow: inset 0 0 0 1px var(--ebk-accent, #e2b84a);
    }
    .ebk-card:focus-visible,
    .ebk-deploy:focus-visible {
      outline: 2px solid var(--ebk-accent, #e2b84a);
      outline-offset: 2px;
    }
    .ebk-card-name {
      margin: 0;
      font-size: 16px;
      line-height: 1.2;
    }
    .ebk-blurb {
      margin: 0;
      min-height: 2.6em;
      color: #d7c9aa;
      font-size: 12px;
      line-height: 1.3;
    }
    .ebk-metrics {
      display: grid;
      gap: 5px;
    }
    .ebk-metric {
      display: grid;
      grid-template-columns: 46px minmax(0, 1fr) 28px;
      align-items: center;
      gap: 6px;
      color: #cbbd9f;
      font-size: 10px;
    }
    .ebk-track {
      height: 5px;
      overflow: hidden;
      border-radius: 99px;
      background: rgba(243, 230, 200, 0.13);
    }
    .ebk-fill {
      height: 100%;
      border-radius: inherit;
      background: var(--ebk-accent, #e2b84a);
    }
    .ebk-value {
      color: #f3e6c8;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .ebk-ability {
      margin: 0;
      color: #f3e6c8;
      font-size: 11px;
      line-height: 1.3;
    }
    .ebk-ability strong { color: var(--ebk-accent, #e2b84a); }
    .ebk-footer {
      display: flex;
      justify-content: flex-end;
      padding-top: 12px;
    }
    .ebk-deploy {
      min-width: min(220px, 100%);
      min-height: 52px;
      padding: 12px 24px;
      border: 1px solid var(--ebk-accent, #e2b84a);
      border-radius: 12px;
      background: color-mix(in srgb, var(--ebk-accent, #e2b84a) 22%, #14110e);
      color: #fff4dc;
      font: 700 16px/1 system-ui, sans-serif;
      cursor: pointer;
      touch-action: manipulation;
    }
    @media (orientation: landscape) and (max-height: 520px) {
      .ebk-panel { width: min(1100px, 100%); padding: 10px 14px; }
      .ebk-heading { margin-bottom: 7px; }
      .ebk-title { font-size: 24px; }
      .ebk-subtitle { font-size: 11px; }
      .ebk-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 7px;
      }
      .ebk-card { gap: 5px; padding: 8px; }
      .ebk-card-name { font-size: 13px; }
      .ebk-blurb { min-height: 3.8em; font-size: 10px; }
      .ebk-metrics { gap: 4px; }
      .ebk-metric { grid-template-columns: 34px minmax(0, 1fr) 22px; gap: 4px; font-size: 9px; }
      .ebk-ability { font-size: 10px; }
      .ebk-footer { padding-top: 7px; }
      .ebk-deploy { min-height: 44px; }
    }
    @media (max-width: 420px) and (orientation: portrait) {
      .ebk-grid { grid-template-columns: 1fr; }
      .ebk-blurb { min-height: 0; }
    }
    @media (hover: none) {
      .ebk-card, .ebk-deploy { -webkit-tap-highlight-color: transparent; }
    }
  `
  document.head.append(style)
  pickerStyle = style
}

function appendMetric(
  parent: HTMLElement,
  name: string,
  value: number,
  maximum: number,
  accent: string,
): void {
  const row = document.createElement('div')
  row.className = 'ebk-metric'

  const label = document.createElement('span')
  label.textContent = name

  const track = document.createElement('span')
  track.className = 'ebk-track'
  track.setAttribute('aria-hidden', 'true')

  const fill = document.createElement('span')
  fill.className = 'ebk-fill'
  fill.style.width = `${Math.max(0, Math.min(100, (value / maximum) * 100))}%`
  fill.style.backgroundColor = accent
  track.append(fill)

  const amount = document.createElement('span')
  amount.className = 'ebk-value'
  amount.textContent = String(value)

  row.append(label, track, amount)
  parent.append(row)
}

export function showClassPicker(
  root: HTMLElement,
  current: ClassId,
  onPick: (id: ClassId) => void,
): () => void {
  ensurePickerStyles()

  const ids = Object.keys(CLASS_DEFS) as ClassId[]
  let maxHp = 0
  let maxSpeed = 0
  let maxDamage = 0

  for (const id of ids) {
    const definition = CLASS_DEFS[id]
    maxHp = Math.max(maxHp, definition.maxHp)
    maxSpeed = Math.max(maxSpeed, definition.moveSpeed)
    maxDamage = Math.max(maxDamage, definition.damage)
  }

  const overlay = document.createElement('div')
  overlay.className = 'ebk-overlay'

  const panel = document.createElement('section')
  panel.className = 'ebk-panel'
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-modal', 'true')
  panel.setAttribute('aria-labelledby', 'ebk-picker-title')

  const heading = document.createElement('header')
  heading.className = 'ebk-heading'

  const title = document.createElement('h1')
  title.id = 'ebk-picker-title'
  title.className = 'ebk-title'
  title.textContent = 'Choose your class'

  const subtitle = document.createElement('p')
  subtitle.className = 'ebk-subtitle'
  subtitle.textContent = 'Pick a role, then deploy.'

  heading.append(title, subtitle)

  const grid = document.createElement('div')
  grid.className = 'ebk-grid'
  grid.setAttribute('role', 'group')
  grid.setAttribute('aria-label', 'Soldier classes')

  const cards = new Map<ClassId, HTMLButtonElement>()
  let selected = current

  const selectClass = (id: ClassId): void => {
    selected = id
    for (const [cardId, card] of cards) {
      const isSelected = cardId === selected
      card.setAttribute('aria-pressed', String(isSelected))
    }
  }

  for (const id of ids) {
    const definition = CLASS_DEFS[id]
    const tuning = CLASS_TUNING[id]

    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'ebk-card'
    card.setAttribute('aria-pressed', String(id === selected))
    card.addEventListener('click', () => selectClass(id))

    const name = document.createElement('h2')
    name.className = 'ebk-card-name'
    name.textContent = definition.name

    const blurb = document.createElement('p')
    blurb.className = 'ebk-blurb'
    blurb.textContent = definition.blurb

    const metrics = document.createElement('div')
    metrics.className = 'ebk-metrics'
    metrics.setAttribute('aria-label', 'Class stats')

    appendMetric(metrics, 'HP', definition.maxHp, maxHp, '#8bc34a')
    appendMetric(metrics, 'Speed', definition.moveSpeed, maxSpeed, '#3aa8ff')
    appendMetric(metrics, 'Damage', definition.damage, maxDamage, '#ff5a36')

    const ability = document.createElement('p')
    ability.className = 'ebk-ability'

    const abilityName = document.createElement('strong')
    abilityName.textContent = definition.ability.name
    ability.append(abilityName, document.createTextNode(` — ${definition.ability.description}`))

    const timing = document.createElement('span')
    timing.textContent = ` Cooldown ${definition.ability.cooldown}s`
    ability.append(timing)

    card.append(name, blurb, metrics, ability)
    grid.append(card)
    cards.set(id, card)
    void tuning
  }

  const footer = document.createElement('footer')
  footer.className = 'ebk-footer'

  const deploy = document.createElement('button')
  deploy.type = 'button'
  deploy.className = 'ebk-deploy'
  deploy.textContent = 'Deploy'
  deploy.addEventListener('click', () => {
    onPick(selected)
    close()
  })
  footer.append(deploy)

  let closed = false
  const close = (): void => {
    if (closed) return
    closed = true
    overlay.remove()
  }

  panel.append(heading, grid, footer)
  overlay.append(panel)
  root.append(overlay)

  return close
}
