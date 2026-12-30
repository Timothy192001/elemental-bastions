import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { PROBLEM_TEXT, type CommandRequest } from '../../bases/siege/commands/index.ts'

export const sides = ['left', 'center', 'right', 'gate'] as const
export type Side = typeof sides[number]
export type Action = Side | 'hold' | 'charge' | 'rally'
export const names = { left: 'Left', center: 'Center', right: 'Right', gate: 'Gate', hold: 'Hold', charge: 'Charge', rally: 'Rally' }
export const colors = { left: '#68e5d2', center: '#9acaff', right: '#ffad77', gate: '#ffda76' }

export interface Party {
  id: string
  number: number
  lane: Side | null
  action: Action | null
  request: CommandRequest | null
}

export class Orders implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  readonly parties: Party[] = []
  revision = 0
  say: (text: string) => void = () => {}

  constructor(match: SiegeMatch) {
    this.match = match
    for (let i = 0; i < 4; i++) this.parties.push({ id: '', number: 0, lane: null, action: null, request: null })
    this.step()
  }

  // Keep each detachment in its own slot, even when a reserve takes a fallen
  // squad's place. The match records accepted requests per squad by identity.
  step(): void {
    const m = this.match
    const list = this.parties
    const live = m.stage === 'outer' && !m.result
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      if (!p.id) continue
      const gone = !live || !m.bands.get(p.id)?.q.members.length
      if (!gone && (!p.request || m['told'].get(p.id) === p.request)) continue
      if (gone) p.id = ''
      p.lane = p.action = p.request = null
      this.revision++
    }
    if (!live) return
    const squads = m.scene.squads
    for (let i = 0; i < squads.length; i++) {
      const id = squads[i].id
      if (this.find(id) || !m.bands.get(id)?.q.members.length) continue
      for (let j = 0; j < list.length; j++) {
        const p = list[j]
        if (p.id) continue
        p.id = id
        // Include lost troops in the numbering, like the existing squad strip.
        let n = 0
        for (const b of m.bands.values()) {
          if (b.q.side === 'attack') n++
          if (b.id === id) break
        }
        p.number = n
        this.revision++
        break
      }
    }
  }

  find(id: string): Party | undefined {
    for (let i = 0; i < this.parties.length; i++) if (this.parties[i].id === id) return this.parties[i]
  }

  give(action: Action, id = ''): string | null {
    const m = this.match
    if (m.stage !== 'outer' || m.result) return PROBLEM_TEXT['not-now']
    this.step()
    const picked = id ? this.find(id) : null
    if (id && !picked) return PROBLEM_TEXT['no-squads']
    const lanes = m.ground.field.lanes
    const ground = m.commander.ground
    const rally = ground.rally
    const previous = m['last']
    let request: CommandRequest
    switch (action) {
      case 'left': request = { command: 'flank-left' }; break
      case 'right': request = { command: 'flank-right' }; break
      case 'gate': request = { command: 'attack-wall', target: lanes.center.goal }; break
      case 'center':
        // Secure the middle of the field, leaving the gate assault a
        // separate order. A regroup ends here even after the squad arrives.
        if (!m.commander.nodes.has('center-2')) return PROBLEM_TEXT['no-way']
        request = { command: 'regroup' }
        ground.rally = ['center-2']
        break
      case 'hold':
        request = { command: 'regroup' }
        ground.rally = undefined
        break
      case 'rally': request = { command: 'follow-hero' }; break
      case 'charge': {
        const lane = picked?.lane
        request = !picked && m.scene.squads.length > 1 ? { command: 'scatter' }
          : { command: 'attack-wall', target: lane ? lanes[lane === 'gate' ? 'center' : lane].goal : undefined }
        break
      }
    }
    if (picked) request.squads = [id]
    let result
    try {
      result = m.command(request)
    } finally {
      ground.rally = rally
      // A detachment is not the default order for idle troops or reserves.
      // Keep the other ranks on their previous march as well.
      if (picked && m['last'] === request) m['last'] = previous
    }
    if (!result.ok) return result.wait ? 'Ready in ' + Math.ceil(result.wait) + 's' : PROBLEM_TEXT[result.reason]
    for (const key of result.squads) {
      const p = this.find(key)
      if (!p) continue
      if (picked && action === 'charge') {
        // A free squad charges the nearest section. Follow the commander's
        // actual choice, including a center squad advancing to the gate.
        const target = m.commander.plans.get(key)?.target?.id
        p.lane = target === lanes.left.goal ? 'left' : target === lanes.right.goal ? 'right'
          : target === lanes.center.goal ? 'gate' : null
      } else if (action === 'rally' || action === 'hold' || action === 'charge') {
        if (!picked || action === 'rally') p.lane = null
      } else p.lane = action
      p.action = action
      p.request = request
    }
    this.revision++
    const word = action === 'center' ? 'Secure the center' : action === 'gate' ? 'Storm the gate'
      : action === 'left' || action === 'right' ? 'Flank ' + action : names[action]
    this.say((picked ? 'Squad ' + picked.number : 'All squads') + ' · ' + word)
    return null
  }

  info() {
    return { id: 'siege-bf-lane-orders', squads: this.parties.map(p => ({ id: p.id, lane: p.lane, action: p.action })) }
  }
}
