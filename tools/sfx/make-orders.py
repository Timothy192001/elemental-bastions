"""Generates the spoken battle orders (Tim 16 Dec: "Make the full set of spoken orders").

Usage: python3 -I tools/sfx/make-orders.py <model dir> <out dir>

<model dir> holds Kokoro-82M's ONNX files (Apache 2.0): kokoro.onnx (kokoro-v1.0.int8.onnx) and voices.bin
(voices-v1.0.bin), from github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0; needs
`pip install kokoro-onnx soundfile`. Writes <out dir>/x/say/<line>-<v>.wav, one per voice, each voice with
its own wording, run through a shout chain (presence lift, compression, soft clip, a short slap of room).
Then run build-sfx.py with <out dir> as one of its raw dirs: keys say-<line>, variation v = voice v, so
voice-lines.ts can keep one speaker on one voice (seed % voices).
"""
import os
import subprocess
import sys

import soundfile as sf
from kokoro_onnx import Kokoro

VOICES = ['am_fenrir', 'bm_george', 'am_onyx']
LINES = {
    'charge': ['Charge!', 'Charge! Charge!', 'At them!'],
    'forward': ['Forward!', 'Move up! Move up!', 'Forward! Push!'],
    'withMe': ['With me!', 'On me! With me!', 'Stay with me!'],
    'takeThem': ['Take them!', 'Cut them down!', 'Take them down!'],
    'holdLine': ['Hold the line!', 'Hold! Hold the line!', 'Hold your ground!'],
    'standFast': ['Stand fast!', "Don't break!", 'Stand your ground!'],
    'followMe': ['Follow me!', 'This way! Follow me!', 'Follow!'],
    'helpMe': ['Help me!', 'I need help here!', 'Help!'],
    'onMe': ["They're on me!", "I'm surrounded!", "They're all over me!"],
    'manDown': ['Man down!', "We've got a man down!", "He's down!"],
    'revive': ["I've got you!", 'On your feet!', "Get up, I've got you!"],
    'captainSpotted': ['Their captain! There!', 'Captain! Over there!', 'There! Their captain!'],
    'warlord': ['Warlord!', "The warlord's here!", 'Warlord! Watch out!'],
    'archers': ['Archers!', 'Get down! Archers!', 'Arrows! Take cover!'],
    'loose': ['Loose!', 'Loose arrows!', 'Release!'],
    'gateBreaking': ["The gate's breaking!", "The gate won't hold!", "The gate's giving way!"],
    'gateOpen': ["It's open! Go!", 'The gate is open! Go!', "We're through! Go!"],
    'postTaken': ['Post taken!', "It's ours!", 'We hold it!'],
    'postLost': ["We've lost the post!", 'They took it!', 'The post is lost!'],
    'fallBack': ['Fall back!', 'Pull back! Pull back!', 'Back! Fall back!'],
    'regroup': ['Regroup!', 'Regroup on me!', 'Form up! Regroup!'],
}
SHOUT = ('highpass=f=170,equalizer=f=2600:t=q:w=1.2:g=7,equalizer=f=400:t=q:w=1:g=-3,'
         'acompressor=threshold=-24dB:ratio=6:attack=3:release=80:makeup=8,asoftclip=type=tanh:param=1.6,'
         'aecho=0.8:0.5:38|71:0.22|0.12')


def main():
    model, out = sys.argv[1], os.path.join(sys.argv[2], 'x', 'say')
    os.makedirs(out, exist_ok=True)
    k = Kokoro(os.path.join(model, 'kokoro.onnx'), os.path.join(model, 'voices.bin'))
    for line, texts in LINES.items():
        for v, (voice, text) in enumerate(zip(VOICES, texts)):
            audio, sr = k.create(text, voice=voice, speed=1.15, lang='en-us')
            raw = os.path.join(out, f'.{line}-{v}.wav')
            sf.write(raw, audio, sr)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', SHOUT, '-ar', '44100',
                            os.path.join(out, f'{line}-{v}.wav')], check=True)
            os.remove(raw)
        print(line)


main()
