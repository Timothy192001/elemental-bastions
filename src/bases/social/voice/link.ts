// One voice connection to one other page. It carries sound both ways from the start, with no mic in it: opening the mic
// later puts a track in (`send`) and changes nothing between the two pages.
import type { IceServer, Note } from './protocol.ts'

/** What is used of the browser's RTCPeerConnection (the tests have their own). */
export type MakeConnection = (config: RTCConfiguration) => RTCPeerConnection

/** Only Opus is offered: every browser has it, and the offer stays small enough for the server's longest message. */
function onlyOpus(t: RTCRtpTransceiver): void {
  try {
    const opus = RTCRtpReceiver.getCapabilities('audio')?.codecs.filter((c) => c.mimeType.toLowerCase() === 'audio/opus')
    if (opus?.length) t.setCodecPreferences(opus)
  } catch {
    /* an older browser: it offers all it has */
  }
}

export class Link {
  readonly n: number
  stream: MediaStream | null = null
  up = false
  private readonly pc: RTCPeerConnection
  private readonly say: (d: Note) => void
  private readonly onstate: (state: 'up' | 'failed' | 'sound') => void
  private sender: RTCRtpSender | null = null
  private track: MediaStreamTrack | null = null
  /** one step after the other: a candidate can come while its offer is still being read */
  private steps: Promise<void> = Promise.resolve()
  private shut = false

  constructor(n: number, ice: IceServer[], make: MakeConnection, say: (d: Note) => void, onstate: (state: 'up' | 'failed' | 'sound') => void) {
    this.n = n
    this.say = say
    this.onstate = onstate
    const pc = (this.pc = make({ iceServers: ice }))
    pc.onicecandidate = (e) => {
      const c = e.candidate
      if (c?.candidate && !this.shut) this.say({ k: 'ice', n, c: c.candidate, mid: c.sdpMid, line: c.sdpMLineIndex })
    }
    pc.ontrack = (e) => {
      this.stream = e.streams[0] ?? new MediaStream([e.track])
      if (!this.shut) this.onstate('sound')
    }
    pc.onconnectionstatechange = () => {
      if (this.shut) return
      const s = pc.connectionState
      this.up = s === 'connected'
      if (s === 'connected') this.onstate('up')
      else if (s === 'failed' || s === 'closed') this.onstate('failed')
    }
  }

  offer(): void {
    this.step(async () => {
      const t = this.pc.addTransceiver('audio', { direction: 'sendrecv' })
      onlyOpus(t)
      this.take(t)
      const d = await this.pc.createOffer()
      if (this.shut) return
      // (said first: setting it starts the candidates, and those must not overtake it)
      this.say({ k: 'offer', n: this.n, sdp: d.sdp ?? '' })
      await this.pc.setLocalDescription(d)
    })
  }

  got(d: Note): void {
    this.step(async () => {
      if (d.k === 'ice') return this.pc.addIceCandidate({ candidate: d.c, sdpMid: d.mid, sdpMLineIndex: d.line }).catch(() => {}) // (one way less)
      await this.pc.setRemoteDescription({ type: d.k, sdp: d.sdp })
      if (d.k === 'answer' || this.shut) return
      const t = this.pc.getTransceivers()[0]
      if (!t) throw new Error('an offer without sound')
      t.direction = 'sendrecv'
      this.take(t)
      const a = await this.pc.createAnswer()
      if (this.shut) return
      this.say({ k: 'answer', n: this.n, sdp: a.sdp ?? '' })
      await this.pc.setLocalDescription(a)
    })
  }

  /** My mic, or nothing, for this one page. */
  send(track: MediaStreamTrack | null): void {
    if (this.track === track) return
    this.track = track
    void this.sender?.replaceTrack(track).catch(() => {})
  }

  close(): void {
    this.shut = true
    this.up = false
    this.pc.onicecandidate = this.pc.ontrack = this.pc.onconnectionstatechange = null
    this.pc.close()
  }

  private take(t: RTCRtpTransceiver): void {
    this.sender = t.sender
    if (this.track) void this.sender.replaceTrack(this.track).catch(() => {})
  }

  private step(f: () => Promise<void>): void {
    this.steps = this.steps.then(() => (this.shut ? undefined : f())).catch(() => {
      if (!this.shut) this.onstate('failed')
    })
  }
}
