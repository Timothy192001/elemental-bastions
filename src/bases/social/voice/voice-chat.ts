// Base voice chat, the page's side, without any page elements: who is in the voice room, a link to each of them, the mic,
// and how loud everybody is from where the player stands.
//
//   const voice = new VoiceChat({ server: duelServer(), room, who: myId, name, speaker: mixerSpeaker(() => audio.output('voice')) })
//   voice.join()                       // hears the others; the mic stays off
//   voice.setMuted(false)              // asks for the mic; then hold `voice.talk(true)`, or setMode('open')
//   each frame: voice.update(me, whereIs)
import { CLOSE } from '../../../net/protocol.ts'
import { Link, type MakeConnection } from './link.ts'
import { Mic, askBrowser, type AskMic, type MicState } from './mic.ts'
import { VOICE_NET, VOICE_PROTOCOL, voiceAddress, type IceServer, type Note, type VoicePeerInfo, type VoiceRefusal, type VoiceServerMsg } from './protocol.ts'
import { inEarshot, voiceGain, voicePan, type VoiceRange } from './proximity.ts'
import type { MakeSpeaker, Speaker } from './speaker.ts'

/** 'push': heard while Talk is held. 'open': heard as long as the mic is on. */
export type VoiceMode = 'push' | 'open'
export type VoiceState = 'off' | 'joining' | 'on' | 'failed'
export type VoiceTrouble = VoiceRefusal | 'offline' | 'replaced'

/** The part of the browser's WebSocket that is used. */
export interface VoiceSocket {
  readyState: number
  send(text: string): void
  close(code?: number, reason?: string): void
  onopen: (() => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: ((e: { code: number }) => void) | null
  onerror: (() => void) | null
}

/** Milliseconds; both give back how to stop. */
export interface VoiceClock {
  now(): number
  every(ms: number, fn: () => void): () => void
  after(ms: number, fn: () => void): () => void
}

export interface Spot {
  x: number
  z: number
}

export interface VoiceChatOptions {
  server: string
  room: string
  /** this player's id in the base, the one `whereIs` is asked about on the others' pages */
  who: string
  name: string
  pass?: string
  /** the same for everybody in a room */
  range?: VoiceRange
  speaker: MakeSpeaker
  /** remembers blocked players and the talk mode (localStorage) */
  store?: { getItem(k: string): string | null; setItem(k: string, v: string): void }
  socket?: (url: string) => VoiceSocket
  connection?: MakeConnection
  mic?: AskMic
  clock?: VoiceClock
}

export interface VoicePerson {
  who: string
  name: string
  /** their mic is open */
  live: boolean
  speaking: boolean
  /** muted by me, for this visit */
  muted: boolean
  link: 'joining' | 'on' | 'failed'
}

export const VOICE_SAVE = 'eb_voice'

const T = {
  /** volumes are worked out this often (ms) */
  step: 100,
  /** a link that is not up by then is tried anew, and how long to wait before each next try (ms) */
  link: 12000,
  again: [1000, 4000, 15000, 30000],
  /** back to the server after a lost connection (ms), and for how long: at first, and once we were in */
  back: [300, 1000, 2500, 5000],
  first: 10000,
  patience: 60000,
  /** louder than this is talking, and it counts as talking this much longer (ms) */
  loud: 0.012,
  hold: 350,
} as const

const wall: VoiceClock = {
  now: () => performance.now(),
  every(ms, fn) {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  },
  after(ms, fn) {
    const id = setTimeout(fn, ms)
    return () => clearTimeout(id)
  },
}

interface Other {
  info: VoicePeerInfo
  link: Link | null
  speaker: Speaker | null
  near: boolean
  spokeAt: number
  speaking: boolean
  tries: number
  failed: boolean
  /** the next try, or giving up on this one */
  stop: (() => void) | null
}

export class VoiceChat {
  state: VoiceState = 'off'
  trouble: VoiceTrouble | null = null
  /** always true to begin with, whatever it was last time */
  muted = true
  mode: VoiceMode = 'push'
  /** something above, or somebody in `people()`, changed */
  onchange: (() => void) | null = null
  readonly who: string
  private readonly o: VoiceChatOptions
  private readonly clock: VoiceClock
  private readonly mic: Mic
  private readonly key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  /** who -> the name they had */
  private readonly blocks = new Map<string, string>()
  private readonly quiet = new Set<string>()
  private readonly others = new Map<number, Other>()
  private readonly spot: Spot = { x: 0, z: 0 }
  private ws: VoiceSocket | null = null
  private stopTick: (() => void) | null = null
  private stopRetry: (() => void) | null = null
  private id = 0
  private ice: IceServer[] = []
  private tryNo = 0
  private since = 0
  private wasIn = false
  private tries = 0
  private heard = 0
  private held = false
  private said = false
  private stepped = -Infinity

  constructor(o: VoiceChatOptions) {
    this.o = o
    this.who = o.who
    this.clock = o.clock ?? wall
    this.mic = new Mic(o.mic ?? askBrowser, () => this.setMuted(true))
    this.load()
  }

  get micState(): MicState {
    return this.mic.state
  }
  /** My voice goes out now. */
  get talking(): boolean {
    return this.state === 'on' && !this.muted && this.mic.track !== null && (this.mode === 'open' || this.held)
  }

  people(): VoicePerson[] {
    return [...this.others.values()].map((p) => ({
      who: p.info.who, name: p.info.name, live: p.info.live, speaking: p.speaking, muted: this.quiet.has(p.info.who),
      link: p.link?.up ? 'on' : p.failed ? 'failed' : 'joining',
    }))
  }
  blocked(): { who: string; name: string }[] {
    return [...this.blocks].map(([who, name]) => ({ who, name }))
  }

  // ---- in and out -----------------------------------------------------------------------------------------------

  join(): void {
    if (this.state === 'joining' || this.state === 'on') return
    this.since = this.clock.now()
    this.wasIn = false
    this.tries = 0
    this.trouble = null
    this.set('joining')
    this.dial()
  }

  leave(): void {
    this.close()
    this.trouble = null
    this.set('off')
  }

  // ---- my mic ---------------------------------------------------------------------------------------------------

  /** Turning it on asks the player for the microphone; false = there is none, `micState` says why. */
  async setMuted(muted: boolean): Promise<boolean> {
    if (muted) {
      this.muted = true
      this.held = false
      this.mic.close()
      this.route()
      return true
    }
    if (this.state !== 'on') return false
    const wait = this.mic.open()
    this.onchange?.()
    const ok = await wait
    if (ok) this.muted = false
    this.route()
    return ok
  }

  setMode(mode: VoiceMode): void {
    if (this.mode === mode) return
    this.mode = mode
    this.held = false
    this.save()
    this.route()
  }

  /** The Talk button or key goes down, or up. It does nothing while muted. */
  talk(down: boolean): void {
    if (this.held === (down && !this.muted)) return
    this.held = down && !this.muted
    this.route()
  }

  // ---- the others -----------------------------------------------------------------------------------------------

  /** I do not hear them, for this visit. They are not told. */
  mutePerson(who: string, on: boolean): void {
    if (on) this.quiet.add(who)
    else this.quiet.delete(who)
    this.stepped = -Infinity
    this.onchange?.()
  }

  /** Neither hears the other, now and on later visits. */
  block(who: string, on: boolean): void {
    if (who === this.who || on === this.blocks.has(who)) return
    if (on) {
      let name = who
      for (const [id, p] of this.others) {
        if (p.info.who !== who) continue
        name = p.info.name
        this.gone(id)
      }
      // (the server keeps this many: the oldest makes room)
      if (this.blocks.size >= VOICE_NET.blocked) this.block(this.blocks.keys().next().value as string, false)
      this.blocks.set(who, name)
    } else this.blocks.delete(who)
    this.save()
    this.say({ t: 'block', who, on })
    this.onchange?.()
  }

  // ---- each frame ----------------------------------------------------------------------------------------------

  /**
   * Volumes, by where everybody stands. Call it every frame; it works ten times a second. `whereIs` writes a player's
   * place into `at`, or says false for one it does not know (who is then not heard, unless the range is 'room').
   */
  update(me: Spot & { yaw: number }, whereIs: (who: string, at: Spot) => boolean): void {
    const now = this.clock.now()
    if (now - this.stepped < T.step) return
    this.stepped = now
    let changed = false
    const room = this.o.range === 'room'
    for (const p of this.others.values()) {
      const known = whereIs(p.info.who, this.spot)
      const dx = known ? this.spot.x - me.x : 0
      const dz = known ? this.spot.z - me.z : 0
      const far = known ? Math.hypot(dx, dz) : Infinity
      p.near = room || inEarshot(far, p.near)
      p.link?.send(p.near ? this.mic.track : null)
      if (!p.speaker && p.link?.stream) p.speaker = this.o.speaker(p.link.stream)
      if (!p.speaker) continue
      p.speaker.set(this.quiet.has(p.info.who) ? 0 : room ? 1 : voiceGain(far), known ? voicePan(me.yaw, dx, dz) : 0)
      if (p.info.live && p.near && p.speaker.level() > T.loud) p.spokeAt = now
      const speaking = p.info.live && now - p.spokeAt < T.hold
      if (speaking !== p.speaking) {
        p.speaking = speaking
        changed = true
      }
    }
    if (changed) this.onchange?.()
  }

  // ---- the server ----------------------------------------------------------------------------------------------

  private dial(): void {
    this.hang()
    const ws = (this.o.socket ?? ((u) => new WebSocket(u) as unknown as VoiceSocket))(voiceAddress(this.o.server, this.o.room))
    this.ws = ws
    this.heard = this.clock.now()
    ws.onopen = () => {
      const o = this.o
      this.say({ t: 'join', v: VOICE_PROTOCOL, who: o.who, name: o.name, key: this.key, pass: o.pass ?? '', blocked: [...this.blocks.keys()] })
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.heard = this.clock.now()
      let m: VoiceServerMsg
      try {
        m = JSON.parse(String(e.data)) as VoiceServerMsg
      } catch {
        return
      }
      this.got(m)
    }
    ws.onclose = (e) => {
      if (this.ws === ws) this.dropped(e.code)
    }
    ws.onerror = () => {} // (its close event follows)
    this.stopTick ??= this.clock.every(VOICE_NET.ping * 1000, () => {
      if (!this.ws) return
      if (this.clock.now() - this.heard > VOICE_NET.silent * 1000) this.dropped(0)
      else this.say({ t: 'ping', c: 0 })
    })
  }

  private got(m: VoiceServerMsg): void {
    switch (m.t) {
      case 'welcome':
        this.id = m.id
        this.ice = m.ice
        this.wasIn = true
        this.tries = 0
        this.said = false
        this.trouble = null
        for (const p of m.peers) this.came(p)
        this.set('on')
        this.route()
        break
      case 'in':
        this.came(m.p)
        this.onchange?.()
        break
      case 'out':
        this.gone(m.id)
        this.onchange?.()
        break
      case 'live': {
        const p = this.others.get(m.id)
        if (!p) break
        p.info.live = m.on
        this.onchange?.()
        break
      }
      case 'note':
        this.note(m.from, m.d)
        break
      case 'refused':
        // (our own last connection may still be sitting there: the server lets go of it soon)
        if (m.why !== 'taken') this.fail(m.why)
        break
      case 'pong':
    }
  }

  private dropped(code: number): void {
    this.hang()
    this.everybodyGone()
    if (code === CLOSE.replaced) return this.fail('replaced')
    const now = this.clock.now()
    if (this.wasIn) {
      this.wasIn = false
      this.since = now
      this.tries = 0
      // (and from now on it waits longer than for a first try)
      this.patience = T.patience
    }
    if (now - this.since > this.patience) return this.fail('offline')
    this.set('joining')
    this.stopRetry = this.clock.after(T.back[Math.min(this.tries++, T.back.length - 1)], () => this.dial())
  }
  private patience: number = T.first

  private fail(why: VoiceTrouble): void {
    this.close()
    this.trouble = why
    this.set('failed')
  }

  /** Everything off, the mic too. */
  private close(): void {
    this.hang()
    this.stopTick?.()
    this.stopTick = null
    this.everybodyGone()
    this.muted = true
    this.held = this.said = false
    this.patience = T.first
    this.mic.close()
  }

  private hang(): void {
    this.stopRetry?.()
    this.stopRetry = null
    const ws = this.ws
    if (!ws) return
    this.ws = null
    ws.onopen = ws.onmessage = ws.onclose = null
    try {
      ws.close(1000)
    } catch {
      /* it never opened */
    }
  }

  private say(m: object): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m))
  }

  // ---- the links ----------------------------------------------------------------------------------------------

  private came(info: VoicePeerInfo): void {
    if (this.blocks.has(info.who) || this.others.has(info.id)) return
    const p: Other = { info, link: null, speaker: null, near: false, spokeAt: -Infinity, speaking: false, tries: 0, failed: false, stop: null }
    this.others.set(info.id, p)
    this.call(p)
  }

  /** One of two makes the offer, always the same one, so they never both do. */
  private call(p: Other): void {
    if (this.id < p.info.id) return
    this.connect(p, ++this.tryNo).offer()
  }

  private connect(p: Other, n: number): Link {
    this.unlink(p)
    const make = this.o.connection ?? ((c) => new RTCPeerConnection(c))
    const link = new Link(n, this.ice, make, (d) => this.say({ t: 'note', to: p.info.id, d }), (state) => {
      if (p.link !== link) return
      if (state === 'up') {
        p.failed = false
        p.tries = 0
        p.stop?.()
        p.stop = null
      } else if (state === 'failed') return this.lost(p)
      this.stepped = -Infinity
      this.onchange?.()
    })
    p.link = link
    p.stop = this.clock.after(T.link, () => this.lost(p))
    return link
  }

  private lost(p: Other): void {
    this.unlink(p)
    p.failed = true
    if (this.id > p.info.id) p.stop = this.clock.after(T.again[Math.min(p.tries++, T.again.length - 1)], () => this.call(p))
    this.onchange?.()
  }

  private note(from: number, d: Note): void {
    const p = this.others.get(from)
    if (!p) return
    if (d.k === 'offer') {
      if (this.id < from) this.connect(p, d.n).got(d)
    } else if (p.link?.n === d.n) p.link.got(d)
  }

  private unlink(p: Other): void {
    p.stop?.()
    p.stop = null
    p.speaker?.stop()
    p.speaker = null
    p.link?.close()
    p.link = null
    p.speaking = false
  }

  private gone(id: number): void {
    const p = this.others.get(id)
    if (!p) return
    this.unlink(p)
    this.others.delete(id)
  }

  private everybodyGone(): void {
    for (const id of [...this.others.keys()]) this.gone(id)
  }

  // ---- bookkeeping ---------------------------------------------------------------------------------------------

  /** After anything about my mic changed: it carries sound or not, and the others know. */
  private route(): void {
    const on = this.talking
    this.mic.hear(on)
    // (a mic that was closed is taken out of every link at once; a new one goes in with the next `update`)
    if (!this.mic.track) for (const p of this.others.values()) p.link?.send(null)
    this.stepped = -Infinity
    if (this.said !== on) {
      this.said = on
      this.say({ t: 'live', on })
    }
    this.onchange?.()
  }

  private set(s: VoiceState): void {
    this.state = s
    if (s !== 'on') this.mic.hear(false)
    this.onchange?.()
  }

  private load(): void {
    try {
      const v = JSON.parse(this.o.store?.getItem(VOICE_SAVE) ?? 'null') as { mode?: unknown; blocked?: unknown } | null
      if (v?.mode === 'open') this.mode = 'open'
      if (Array.isArray(v?.blocked)) {
        for (const b of v.blocked.slice(0, VOICE_NET.blocked) as unknown[]) {
          if (Array.isArray(b) && typeof b[0] === 'string' && typeof b[1] === 'string') this.blocks.set(b[0], b[1].slice(0, 32))
        }
      }
    } catch {
      /* nothing saved */
    }
  }

  private save(): void {
    try {
      this.o.store?.setItem(VOICE_SAVE, JSON.stringify({ mode: this.mode, blocked: [...this.blocks] }))
    } catch {
      /* private browsing: blocks last for this visit */
    }
  }
}
