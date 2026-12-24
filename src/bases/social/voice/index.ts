// Voice chat in a base (EB 5.3). README.md says how to wire it. The server's side is `server/index.ts`.
export { VoiceChat, type Spot, type VoiceChatOptions, type VoiceClock, type VoiceMode, type VoicePerson, type VoiceSocket, type VoiceState, type VoiceTrouble } from './voice-chat.ts'
export { createVoicePanel, type VoicePanel, type VoicePanelOptions } from './voice-ui.ts'
export { mixerSpeaker, type MakeSpeaker, type Speaker } from './speaker.ts'
export { PROXIMITY, inEarshot, voiceGain, voicePan, type VoiceRange } from './proximity.ts'
export { VOICE_NET, VOICE_PROTOCOL, voiceAddress, type IceServer } from './protocol.ts'
export type { MicState } from './mic.ts'
