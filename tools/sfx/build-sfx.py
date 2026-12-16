"""Builds public/sfx from CC0 recordings (Tim 14 Dec: "real recorded sounds").

Usage: python3 -I tools/sfx/build-sfx.py <raw dir> [<raw dir> ...]

Each <raw dir> holds OpenGameArt downloads, unpacked under x/ (a glob is looked for in every raw dir; long
recordings cut at silences by a splitter live under x/<name>/seg-NN.wav) (see CREDITS in BANK below; every pack is
CC0 1.0). Each sound key gets up to N variations: trimmed of lead-in silence, cut to `most` seconds with a
short fade, mono 44.1 kHz, peak-normalised to `peak` dBFS, MP3 64 kbit/s (every phone browser decodes
MP3). Writes public/sfx/<key>-<i>.mp3, public/sfx/CREDITS.txt and src/game/sound-files.ts (how many
variations each key has). Run again after changing BANK; old files of a key are removed first.
"""
import glob
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, 'public', 'sfx')

# key: (source globs under the raw dir, most seconds, peak dBFS, credit[, options])
# A glob may end in '@a-b' (seconds): only that slice of each file. Options: 'cap' most variations (10),
# 'kbps' MP3 bit rate (64), 'loop' a seamless loop (no trim; the tail crossfaded into the head, `most` long).
V = 'x/RPG_Male_Adventurer/**/'
K = 'x/150gameeffectsounds/**/'
BANK = {
    # bodies: fists and feet landing
    'hit-light': ([K + 'impact_punch_medium_00[0-4]*.wav', 'x/qubodupPunch/**/qubodupPunch0[1-5].flac'], 0.45, -1, 'kenney+qubodup'),
    'hit-heavy': ([K + 'impact_punch_heavy_00[0-4]*.wav'], 0.6, -1, 'kenney'),
    'thwack': (['x/thwack-1.0/**/thwack-0[1-6].wav'], 0.5, -2, 'thwack'),
    # a fist on a guard / armour
    'block': (['x/impact_-_starninjas/**/impact.[1-8].ogg'], 0.5, -2, 'starninjas'),
    'clink': (['clink1_0.wav', 'clink2.wav', 'clink3.wav'], 0.6, -6, 'metal-impact'),
    # the air a fist or kick moves
    'swish': (['x/swishes/**/swish-[1-9].wav'], 0.25, -3, 'swishes'),
    'swoosh': (['x/swoshes/**/swosh-0[135689].flac', 'x/swoshes/**/swosh-1[0-4].flac'], 0.45, -2, 'swoshes'),
    # falls and landings
    'thud': (['x/wet_towel_on_floor/**/wet_towel_on_floor-0[1-8].flac', 'thud2.wav', 'thud3.wav'], 0.6, -2, 'towel+metal-impact'),
    'blast': ([K + 'BlastImpact_0[1-3]*.wav', K + 'low_frequency_explosion_00[01]*.wav'], 1.6, -1, 'kronbits+kenney'),
    # footsteps
    'step-stone': (['x/Fantozzi-footsteps/**/*Stone*.flac'], 0.35, -3, 'fantozzi'),
    'step-soft': (['x/Fantozzi-footsteps/**/*Sand*.flac'], 0.35, -3, 'fantozzi'),
    'step-water': (['x/water-splash-slime-sfx/**/splash_0[1-6].ogg'], 0.4, -4, 'water-splash'),
    # fire
    'fire-catch': (['flame.ogg', 'ignition.flac', 'x/legit*/**/LEGIT_FIR_Fire_Staff [1-6]-Audio.wav'], 0.9, -2, 'flame+ignition+legit'),
    'fire-hit': ([K + 'Fire Spell Impact [1-5]_s06.wav'], 1.4, -1, 'lentikula'),
    'boom': ([K + 'explosion_crunch_00[0-4]*.wav', 'explosion_dull.flac'], 1.8, -1, 'kenney+dull'),
    # water
    'splash': (['x/ezwa-water_splash/**/water_splash-0[1-6].flac', 'splash1_0.wav', 'splash2_0.wav'], 1.0, -2, 'ezwa+splash'),
    'water-hit': ([K + 'Water Spell Impact [1-5]_s06.wav'], 1.4, -1, 'lentikula'),
    'ice': ([K + 'Ice Spell Impact [1-5]_s06.wav'], 1.2, -2, 'lentikula'),
    'shatter': ([K + 'BreakGlass_0[1-3]*.wav'], 1.0, -3, 'comigo'),
    # earth
    'earth-hit': ([K + 'Earth Spell Impact [1-5]_s07.wav'], 1.5, -1, 'lentikula'),
    'stones': (['x/80-CC0-RPG-SFX_0/**/stones_0[1-4].ogg'], 1.0, -3, 'rpg80'),
    'rumble': (['rumble.wav'], 1.6, -2, 'rumble'),
    # air
    'wind-hit': ([K + 'Wind Spell Impact [1-5]_s07.wav'], 1.3, -1, 'lentikula'),
    'gust': (['whoosh2_0.wav', 'short wind sound.wav', 'wind1.wav', 'wind2.wav'], 1.2, -3, 'air-whoosh+wind'),
    # skill moves
    'zap': ([K + 'Lightning Spell Impact [1-5]_s06.wav'], 1.2, -2, 'lentikula'),
    'heal': ([K + 'Healing Spell Impact [1-5]_s08.wav'], 1.4, -4, 'lentikula'),
    # voices (sound plan Step 3-4): one voice for the heroes, other voices for the rest
    'effort': ([V + 'attack[0-8].wav'], 0.6, -3, 'adventurer'),
    'effort-big': ([V + 'attackbig[0-5].wav'], 1.1, -2, 'adventurer'),
    'pain': ([V + 'hurt[0-46-9].wav'], 0.8, -3, 'adventurer'),
    'pain-crowd': (['x/painsounds/*.ogg', 'x/slightscreams/slightscream-0[1-9].flac', 'x/manhurt/seg-0[135].wav', 'hurt_01.mp3'], 0.8, -3,
                   'emopreben+qubodup-scream+manhurt+ezduzziteh', {'cap': 14}),
    'cry': ([V + 'death[01].wav', 'x/deathgrunts/seg-0[1-468].wav', 'x/deathgrunts/seg-09.wav', 'x/deathgrunts/seg-1[0246].wav',
             'x/deathgrunts/seg-19.wav'], 1.9, -3, 'adventurer+bard', {'cap': 14}),
    'yes': ([V + 'yes[01].wav'], 0.8, -3, 'adventurer'),
    'victory': ([V + 'victory[01].wav'], 1.6, -3, 'adventurer'),
    # the battle: crowds, cheers, drums and horns
    'cheer': (['cheers_1.ogg'], 2.0, -3, 'auravoice'),
    'crowd': (['crowd_shouting.ogg@1-8', 'crowd_shouting.ogg@9-16', 'crowd_shouting.ogg@18-25'], 7.0, -3, 'starninjas-crowd', {'kbps': 48}),
    'crowd-loop': (['crowd_shouting.ogg@2-15'], 12.0, -4, 'starninjas-crowd', {'loop': True, 'kbps': 48}),
    'drums': (['horde_war_drums_by_william_hector.wav'], 14.77, -2, 'hector', {'loop': True, 'kbps': 48}),
    'horn': (['theircoming3.ogg', 'theircoming.ogg@0-6.5'], 6.5, -3, 'stumpystrust', {'kbps': 48}),
}
# spoken orders, made by tools/sfx/make-orders.py (variation v = voice v)
ORDERS = ['charge', 'forward', 'withMe', 'takeThem', 'holdLine', 'standFast', 'followMe', 'helpMe', 'onMe', 'manDown',
          'revive', 'captainSpotted', 'warlord', 'archers', 'loose', 'gateBreaking', 'gateOpen', 'postTaken', 'postLost',
          'fallBack', 'regroup']
for _line in ORDERS:
    BANK['say-' + _line] = ([f'x/say/{_line}-[0-9].wav'], 2.2, -3, 'kokoro', {'kbps': 48})

CREDITS = {
    'kenney': 'Kenney, Impact Sounds / Sci-fi Sounds (kenney.nl), CC0 1.0, via "150 CC0 combat sound effects" (opengameart.org/content/150-combat-sound-effects)',
    'kronbits': 'Kronbits, 200 Free SFX, CC0 1.0, via the same 150 pack',
    'comigo': "Cosmo Myzrail Gorynych, CoMiGo's Bleeps and Bloops, CC0 1.0, via the same 150 pack",
    'lentikula': 'lentikula, Basic / Druid / Healing Spell Impacts, CC0 1.0, via the same 150 pack',
    'qubodup': 'qubodup, Punch (opengameart.org/content/punch), CC0',
    'thwack': 'Thwack sounds (opengameart.org/content/thwack-sounds), CC0',
    'starninjas': '10 impact/shield blocks (opengameart.org/content/10-impactshield-blocks), CC0',
    'metal-impact': 'Metal impact sounds (opengameart.org/content/metal-impact-sounds), CC0',
    'swishes': 'Swishes sound pack (opengameart.org/content/swishes-sound-pack), CC0',
    'swoshes': 'Swish - bamboo stick weapon swhoshes (opengameart.org/content/swish-bamboo-stick-weapon-swhoshes), CC0',
    'towel': '12 wet towel hitting/falling/punching floor sounds (opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds), CC0',
    'dull': 'Dull explosion (opengameart.org/content/dull-explosion), CC0',
    'fantozzi': "Fantozzi's footsteps grass/sand & stone (opengameart.org/content/fantozzis-footsteps-grasssand-stone), CC0",
    'water-splash': '40 CC0 water / splash / slime SFX (opengameart.org/content/40-cc0-water-splash-slime-sfx), CC0',
    'flame': 'Catching fire (opengameart.org/content/catching-fire), CC0',
    'ignition': 'Flare ignition (opengameart.org/content/flare-ignition), CC0',
    'legit': 'LEGIT Audio, Fire staff sound effects (opengameart.org/content/fire-staff-sound-effects), CC0',
    'ezwa': '6 short water splashes (opengameart.org/content/6-short-water-splashes), CC0',
    'splash': 'Water splash and sand footsteps (opengameart.org/content/water-splash-and-sand-footsteps), CC0',
    'rpg80': '80 CC0 RPG SFX (opengameart.org/content/80-cc0-rpg-sfx), CC0',
    'rumble': 'Rumble FX (opengameart.org/content/rumble-fx), CC0',
    'air-whoosh': 'Air whoosh (opengameart.org/content/air-whoosh), CC0',
    'kokoro': 'Spoken orders: generated with Kokoro-82M (hexgrad, Apache 2.0) by tools/sfx/make-orders.py',
    'adventurer': 'wolfwoot, Voice clip pack: male adventurer (opengameart.org/content/voice-clip-pack-male-adventurer-rpg), CC0',
    'emopreben': 'Emopreben, Pain sounds (opengameart.org/content/pain-sounds-by-emopreben), CC0',
    'qubodup-scream': 'qubodup, 15 vocal male strain/hurt/pain/jump sounds (opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds), CC0',
    'manhurt': 'Man hurt sounds (opengameart.org/content/man-hurt-sounds), CC0',
    'ezduzziteh': 'Hurt sound effects (opengameart.org/content/hurt-sound-effects), CC0',
    'bard': 'TheBardOfBlasphemy, Grunts: male death and pain (opengameart.org/content/grunts-male-death-and-pain), CC0',
    'auravoice': 'AuraVoice, Cheers (opengameart.org/content/cheers-0), CC0',
    'starninjas-crowd': 'StarNinjas, Crowd shouting/speaking ambience (opengameart.org/content/crowd-shoutingspeaking-ambience), CC0',
    'hector': 'William Hector, Horde war drums loop (opengameart.org/content/horde-war-drums-loop), CC0',
    'stumpystrust': "Their coming: generic horn sound (opengameart.org/content/their-coming-generic-horn-sound), CC0",
    'wind': 'Short wind sound (opengameart.org/content/short-wind-sound) and Wind (opengameart.org/content/wind1), CC0',
}

RATE = 44100


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def looped(x, most):
    # a seamless loop `most` seconds long: the next 0.4 s crossfaded (equal power) into the head
    n = min(len(x), int(most * RATE))
    fade = min(int(0.4 * RATE), len(x) - n) if len(x) > n else int(0.4 * RATE)
    y = x[:n].copy()
    if len(x) >= n + fade:
        tail = x[n:n + fade]
    else:
        tail = y[-fade:].copy()
        y = y[:-fade]
    k = np.linspace(0, np.pi / 2, fade)
    y[:fade] = y[:fade] * np.sin(k) + tail * np.cos(k)
    return y - y.mean()


def slice_of(x, spec):
    a, b = (float(v) for v in spec.split('-'))
    return x[int(a * RATE):int(b * RATE)]


def shape(x, most):
    a = np.abs(x)
    if a.max() <= 0:
        return None
    # trim the lead-in: start 4 ms before the first sample above 3% of the peak
    on = np.argmax(a > a.max() * 0.03)
    x = x[max(0, on - int(0.004 * RATE)):]
    # end where it falls under 0.5% of the peak for good, at most `most` seconds
    a = np.abs(x)
    loud = np.where(a > a.max() * 0.005)[0]
    end = min(len(x), loud[-1] + int(0.03 * RATE), int(most * RATE))
    x = x[:end].copy()
    fade = min(len(x) // 3, int(0.06 * RATE))
    if fade > 0:
        x[-fade:] *= np.linspace(1, 0, fade) ** 2
    x -= x.mean()
    return x


def main():
    raws = [os.path.abspath(a) for a in sys.argv[1:]]
    os.makedirs(OUT, exist_ok=True)
    counts = {}
    used = set()
    for key, (globs, most, peak, credit, *more) in BANK.items():
        opts = more[0] if more else {}
        for old in glob.glob(os.path.join(OUT, f'{key}-*.mp3')):
            os.remove(old)
        files = []
        for g in globs:
            g, _, part = g.partition('@')
            for raw in raws:
                files += [(f, part) for f in sorted(glob.glob(os.path.join(raw, g), recursive=True))]
        files = list(dict.fromkeys(files))[:opts.get('cap', 10)]
        n = 0
        for src, part in files:
            x = decode(src)
            if part:
                x = slice_of(x, part)
            x = looped(x, most) if opts.get('loop') else shape(x, most)
            if x is None or len(x) < RATE * 0.03:
                continue
            x *= (10 ** (peak / 20)) / np.abs(x).max()
            dst = os.path.join(OUT, f'{key}-{n}.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f64le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                            '-codec:a', 'libmp3lame', '-b:a', f"{opts.get('kbps', 64)}k", dst], input=x.tobytes(), check=True)
            n += 1
        if n == 0:
            raise SystemExit(f'no sources for {key}')
        counts[key] = n
        used.update(credit.split('+'))
        print(f'{key:12s} {n:2d} from {len(files)}')
    with open(os.path.join(OUT, 'CREDITS.txt'), 'w') as f:
        f.write('Sound effects in this folder are CC0 1.0 (public domain) recordings (the spoken orders are generated, see below), trimmed, mixed to mono and\n')
        f.write('normalised by tools/sfx/build-sfx.py. Attribution is not required; credited with thanks:\n\n')
        for c in sorted(used):
            f.write(f'- {CREDITS[c]}\n')
    with open(os.path.join(REPO, 'src', 'game', 'sound-files.ts'), 'w') as f:
        f.write('// Made by tools/sfx/build-sfx.py: how many recorded variations each sound key has in public/sfx.\n')
        f.write('export const SOUND_FILES = {\n')
        for k, n in counts.items():
            f.write(f"  '{k}': {n},\n")
        f.write('} as const\n\nexport type SoundKey = keyof typeof SOUND_FILES\n')
    total = sum(os.path.getsize(p) for p in glob.glob(os.path.join(OUT, '*.mp3')))
    print(f'{sum(counts.values())} files, {total / 1024:.0f} KB')


main()
