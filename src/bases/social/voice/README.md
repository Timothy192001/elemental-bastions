# Proximity voice chat (EB 5.3)

Players in the same base talk by mic, louder the nearer they stand. The sound goes straight from page to page (WebRTC);
the duel server only says who is there and passes the notes two pages need to find each other. No new package.

| File | What |
| --- | --- |
| `protocol.ts` | Every message, both ways, and the checks on what a page sends (`parseVoice`) |
| `proximity.ts` | Pure: `voiceGain` (full to 3 m, silent from 24 m), `voicePan`, `inEarshot` |
| `voice-chat.ts` | `VoiceChat`: the room, a link to each player, mute, push-to-talk, block, volumes |
| `link.ts`, `mic.ts`, `speaker.ts` | One WebRTC connection; the microphone; a voice played into the game's mixer |
| `voice-ui.ts` | `createVoicePanel`: the Voice, Mic and Talk buttons and the panel (`ebvc-` CSS, V on a keyboard) |
| `server/` | `VoiceRooms` / `VoiceRoom` (node), `party.ts` (PartyKit). The page imports only `index.ts` |

## Wiring

The page, when a base with other players opens (`duelServer()` from `src/net/config.ts`; skip it all when that is `''`):

```ts
const voice = new VoiceChat({ server: duelServer(), room: baseCode, who: myId, name: myName,
  speaker: mixerSpeaker(() => audio.output('voice')), store: localStorage })
const voicePanel = createVoicePanel(voice, { onOpen: (open) => controls.enable(!open) })
me.x = walker.state.x; me.z = walker.state.z; me.yaw = walker.orbit.yaw   // each frame, `me` made once
voice.update(me, whereIs)
voicePanel.destroy()                                                // on leaving the base
```

- `baseCode`: letters and digits, 32 at most, the same for everybody in that base.
- `myId`: no spaces, 64 characters at most, the id the others' pages know this player's figure by. Blocks are kept by it.
- `whereIs(who, at)`: write that player's place into `at.x`, `at.z` and return true; false for one who is not there.
  Make it once, not anew each frame.
- `range: 'room'` instead of the default `'near'` makes everybody equally loud. The same for all in a room.

Node, in `server/node.ts` (tried as written, then taken out again: that file is not this step's):

```ts
import { VoiceRooms } from '../src/bases/social/voice/server/index.ts'
const PATH = /^\/(?:parties\/(main|lobby|voice)|party)\/([A-Za-z0-9]{1,32})\/?$/
const voice = new VoiceRooms({ clock })                                                        // beside `lobby`
(ws) => join(ws, at[1] === 'voice' ? voice.at(code) : queue ? lobby : roomFor(code))           // in the upgrade
voice.close()                                                                                  // in close()
```

PartyKit, in `server/partykit.json`: `"parties": { ..., "voice": "../src/bases/social/voice/server/party.ts" }`.

## Privacy

- Nothing is joined until the player presses Join voice. Joining does not ask for the mic: it only listens.
- The mic is off at every visit, also if it was on last time. The browser asks the first time it is turned on. Turning it
  off lets go of it (the recording light goes out). Leaving the page or switching apps turns it off.
- With the mic on, it is hold-to-talk unless the player picks always on.
- Nothing is sent to somebody out of earshot, rather than sent and played silently.
- Block works both ways and is remembered (`localStorage` `eb_voice`). Mute is one-sided, for the visit, and not told.
- Players' devices connect directly, so they can see each other's network address. The panel says so before joining.

## Limits

- **It needs a server that is up.** `LIVE_SERVER` in `src/net/config.ts` is empty, so the published game has no voice yet.
- **Some networks need a TURN server.** By default pages use Google's public STUN server, which is not enough between
  some mobile and office networks: those two see "No connection, trying again". Give `VoiceRooms` an `ice` function that
  returns a TURN server with short-lived passwords.
- **Ids are the page's word** unless `VoiceRooms` gets `allow(who, pass, room)`. Until then a blocked player can come back
  under another id. Settle that before strangers can meet in a base.
- 10 voices a room: everybody sends to everybody in earshot. More would need a server that mixes sound.
- Tried in Chromium only. Safari on an iPhone and Firefox still need a try on real devices.

## Test file

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/social/voice/voice.test.ts
```

The real room and client on made-up sockets, connections and microphones.
